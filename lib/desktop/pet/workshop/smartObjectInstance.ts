import * as THREE from 'three';
import {
  DEFAULT_TREE_DECOR_CONFIG,
  TREE_PALETTE_PRESETS,
  type BoxTextureId,
  type CustomTreeOrnament,
  type TreeDecorConfig,
  type TreeVfxId,
} from '../settings';
import type { PetWorkshopItemManifest, WorkshopLoadedAsset } from './types';
import { disposeWorkshopAsset } from './workshopLoader';

export type SmartObjectAnimationHook =
  | 'onIdle'
  | 'onInteractStart'
  | 'onInteractLoop'
  | 'onInteractEnd'
  | 'onImpact'
  | 'onMove';

export interface SocketWorldTransform {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

interface SpringState {
  node: THREE.Object3D;
  baseEuler: THREE.Euler;
  angleX: number;
  angleZ: number;
  velX: number;
  velZ: number;
}

interface GlowState {
  material: THREE.MeshStandardMaterial;
  baseIntensity: number;
}

const CROSSFADE_SEC = 0.15;

/** Builds a soft radial golden glow texture purely in memory (zero DOM canvas needed). */
function createRadialGlowTexture(size = 32): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = ((x + 0.5) / size - 0.5) * 2;
      const dy = ((y + 0.5) / size - 0.5) * 2;
      const r = Math.min(1, Math.hypot(dx, dy));
      const falloff = Math.max(0, 1 - r);
      const alpha = Math.min(1, Math.pow(falloff, 2.3) * 0.92 + Math.pow(falloff, 1.35) * 0.38);
      const warmMix = r < 0.35 ? 0 : Math.min(1, (r - 0.35) / 0.65);
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = Math.round(250 - warmMix * 68);
      data[idx + 2] = Math.round(225 - warmMix * 165);
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Runtime controller for a spawned Workshop Smart Object `.glb`.
 * Owns slot reservations, AnimationMixer crossfades, procedural node tags
 * (`WHEEL_*`, `SPRING_*`, `GLOW_*`, `HINGE_*`), and universal squash/wobble juice.
 * Uses pre-allocated scratch objects to avoid per-frame GC allocations.
 */
export class SmartObjectInstance {
  public readonly instanceId: string;
  public readonly asset: WorkshopLoadedAsset;
  public readonly manifest: PetWorkshopItemManifest;
  public readonly slotReservations = new Map<string, string | null>();

  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly animatedNodeNames = new Set<string>();
  private activeAction: THREE.AnimationAction | null = null;
  private activeHook: SmartObjectAnimationHook | null = null;
  private activeClipName: string | null = null;
  private pendingLoopClip: string | null = null;
  private pendingLoopHook: SmartObjectAnimationHook | null = null;
  private autoIdle = false;

  private readonly springs: SpringState[] = [];
  private readonly hinges: SpringState[] = [];
  private readonly glows: GlowState[] = [];

  // Physical mechanical keycap switch state (when Keycap_Top node is present)
  private readonly keycapTop: THREE.Object3D | null = null;
  private readonly keycapBaseY: number = 0;
  private readonly keycapLeds: Array<{ node: THREE.Object3D; baseScale: THREE.Vector3 }> = [];
  private readonly keycapCapMats: THREE.MeshStandardMaterial[] = [];
  private readonly keycapSwitchStemMats: THREE.MeshStandardMaterial[] = [];
  private readonly keycapSwitchCollarMats: THREE.MeshStandardMaterial[] = [];
  private readonly keycapUndersideGlowMats: THREE.MeshStandardMaterial[] = [];
  private keycapPress = 0;
  private keycapVel = 0;
  private manualPressed = false;
  private keycapMinHold = 0;
  // Physical wide-open cardboard box flap hinges (when flap_front/back/left/right exist)
  private readonly boxFlaps: Array<{
    node: THREE.Object3D;
    axis: 'x' | 'z';
    restAngle: number;
    closedAngle: number;
    angle: number;
    vel: number;
    phase: number;
    kickSign: number;
  }> = [];
  private readonly boxLabelMats: THREE.MeshStandardMaterial[] = [];
  private readonly boxWallMats: THREE.MeshStandardMaterial[] = [];
  private readonly boxInnerMats: THREE.MeshStandardMaterial[] = [];
  private boxWallTexture: THREE.Texture | null = null;
  private boxLabelTexture: THREE.Texture | null = null;
  private boxClosed = false;
  private boxFlapClock = 0;
  // Physical shopping cart facing yaw, wheel rolling, and drive tilt
  private readonly cartWheels: THREE.Object3D[] = [];
  private readonly cartBody: THREE.Object3D | null = null;
  private readonly cartBodyBaseRotX: number = 0;
  private cartYaw = 0;
  private cartTargetYaw = 0;
  private cartTilt = 0;
  private cartTiltTarget = 0;
  private interacting = false;

  // Holiday tree DIY & lighting/VFX handles
  private isHolidayTree = false;
  private treeRoot: THREE.Object3D | null = null;
  private treeFoliage: THREE.Object3D | null = null;
  private treePotCeramic: THREE.Object3D | null = null;
  private treePotWood: THREE.Object3D | null = null;
  private treeStarTop: THREE.Object3D | null = null;
  private treeTopBow: THREE.Object3D | null = null;
  private treeDecoGroups: {
    baubles?: THREE.Object3D;
    lights?: THREE.Object3D;
    garland?: THREE.Object3D;
    bows?: THREE.Object3D;
    bells?: THREE.Object3D;
    gifts?: THREE.Object3D;
  } = {};
  private treeTemplateBow: THREE.Object3D | null = null;
  private treeTemplateBells: THREE.Object3D | null = null;
  private treeTemplateStar: THREE.Object3D | null = null;
  private treePotMats: THREE.MeshStandardMaterial[] = [];
  private treeBaubleMatsA: THREE.MeshStandardMaterial[] = [];
  private treeBaubleMatsB: THREE.MeshStandardMaterial[] = [];
  private treeBaubleMatsC: THREE.MeshStandardMaterial[] = [];
  private customTreeDecoGroup: THREE.Group | null = null;
  private customLightMats: THREE.MeshStandardMaterial[] = [];
  private customLightHalos: THREE.Sprite[] = [];
  private customStarHalos: THREE.Sprite[] = [];
  private hasTreeDecor = false;
  private treeLightsOn = true;
  private treeGlowTexture: THREE.DataTexture | null = null;
  private treeFairyGlows: Array<{
    material: THREE.MeshStandardMaterial;
    baseColor: THREE.Color;
    baseEmissive: THREE.Color;
    baseIntensity: number;
    phase: number;
  }> = [];
  private treeFairyHalos: Array<{
    sprite: THREE.Sprite;
    baseScale: number;
    phase: number;
  }> = [];
  private treeStarGlows: Array<{
    material: THREE.MeshStandardMaterial;
    baseEmissive: THREE.Color;
    baseIntensity: number;
  }> = [];
  private treeStarHalo: THREE.Sprite | null = null;
  private treeStarHaloBaseScale = 0.48;
  private treeStarLight: THREE.PointLight | null = null;
  private treeWarmLight: THREE.PointLight | null = null;
  private treeVfxGroup: THREE.Group | null = null;
  private treeVfxMode: TreeVfxId = 'none';
  private treeVfxClock = 0;
  private treeVfxParticles: Array<{
    mesh: THREE.Object3D;
    phase: number;
    speed: number;
    radius: number;
    angle: number;
    y: number;
    sway: number;
    spinX: number;
    spinY: number;
  }> = [];

  // Procedural Layer 3 juice
  private squashTimer = 0;
  private squashStrength = 0;
  private wobbleTimer = 0;
  private wobbleDir = 1;
  private glowPulseTimer = 0;
  private moveAnimSpeed = 0;

  // Reusable scratch objects (zero per-frame allocations)
  private readonly scratchVec = new THREE.Vector3();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchProj = new THREE.Vector3();
  private disposed = false;

  constructor(instanceId: string, asset: WorkshopLoadedAsset) {
    this.instanceId = instanceId;
    this.asset = asset;
    this.manifest = asset.manifest;

    // Initialize slot reservation map for every SOCKET_* in the scene
    asset.nodes.sockets.forEach((_, socketName) => {
      this.slotReservations.set(socketName, null);
    });

    this.mixer = new THREE.AnimationMixer(asset.modelRoot);
    this.actions.clear();
    this.animatedNodeNames.clear();
    asset.clips.forEach((clip, name) => {
      this.actions.set(name, this.mixer.clipAction(clip));
      for (const track of clip.tracks) {
        const dot = track.name.indexOf('.');
        this.animatedNodeNames.add(dot >= 0 ? track.name.slice(0, dot) : track.name);
      }
    });

    this.mixer.addEventListener('finished', this.onMixerFinished);

    // Initialize SPRING_* and HINGE_* states
    for (const node of asset.nodes.springs) {
      this.springs.push({
        node,
        baseEuler: node.rotation.clone(),
        angleX: 0,
        angleZ: 0,
        velX: 0,
        velZ: 0,
      });
    }
    for (const node of asset.nodes.hinges) {
      this.hinges.push({
        node,
        baseEuler: node.rotation.clone(),
        angleX: 0,
        angleZ: 0,
        velX: 0,
        velZ: 0,
      });
    }

    // Index GLOW_* emissive materials
    const seenGlowMats = new Set<THREE.Material>();
    for (const glowNode of asset.nodes.glows) {
      glowNode.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          const std = mat as THREE.MeshStandardMaterial;
          if (std.isMeshStandardMaterial && !seenGlowMats.has(std)) {
            seenGlowMats.add(std);
            this.glows.push({
              material: std,
              baseIntensity: std.emissiveIntensity ?? 1,
            });
          }
        }
      });
    }

    // Detect mechanical keycap switch nodes for physical press/release & live color customization
    const keycapNode = asset.modelRoot.getObjectByName('Keycap_Top') ?? null;
    if (keycapNode) {
      this.keycapTop = keycapNode;
      this.keycapBaseY = keycapNode.position.y;
      const collectUniqueMats = (rootNode: THREE.Object3D | null, out: THREE.MeshStandardMaterial[]) => {
        if (!rootNode) return;
        rootNode.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh || !mesh.material) return;
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => {
              const cloned = m.clone();
              if ((cloned as THREE.MeshStandardMaterial).isMeshStandardMaterial) out.push(cloned as THREE.MeshStandardMaterial);
              return cloned;
            });
          } else {
            const cloned = mesh.material.clone();
            mesh.material = cloned;
            if ((cloned as THREE.MeshStandardMaterial).isMeshStandardMaterial) out.push(cloned as THREE.MeshStandardMaterial);
          }
        });
      };
      collectUniqueMats(asset.modelRoot.getObjectByName('keycap_pbt_shell') ?? null, this.keycapCapMats);
      collectUniqueMats(asset.modelRoot.getObjectByName('Switch_Stem') ?? null, this.keycapSwitchStemMats);
      collectUniqueMats(asset.modelRoot.getObjectByName('switch_top_collar') ?? null, this.keycapSwitchCollarMats);
      collectUniqueMats(asset.modelRoot.getObjectByName('keycap_underside_rgb') ?? null, this.keycapUndersideGlowMats);
      asset.modelRoot.traverse((child) => {
        if (child.name && child.name.startsWith('rgb_led_')) {
          this.keycapLeds.push({ node: child, baseScale: child.scale.clone() });
        }
      });
    }

    // Detect cardboard box flaps and fold them wide open downward so pets inside are clearly visible
    const flapSpecs: Array<{ name: string; axis: 'x' | 'z'; deg: number; closedDeg: number; phase: number; kickSign: number }> = [
      { name: 'flap_front', axis: 'x', deg: 218, closedDeg: 3.5, phase: 0, kickSign: -1 },
      { name: 'flap_back', axis: 'x', deg: -148, closedDeg: -3.5, phase: 1.4, kickSign: 1 },
      { name: 'flap_left', axis: 'z', deg: 228, closedDeg: 0, phase: 0.7, kickSign: -1 },
      { name: 'flap_right', axis: 'z', deg: -228, closedDeg: 0, phase: 2.1, kickSign: 1 },
    ];
    for (const spec of flapSpecs) {
      const node = asset.modelRoot.getObjectByName(spec.name);
      if (!node) continue;
      const rad = (spec.deg * Math.PI) / 180;
      const closedRad = (spec.closedDeg * Math.PI) / 180;
      node.rotation.set(
        spec.axis === 'x' ? rad : 0,
        0,
        spec.axis === 'z' ? rad : 0,
      );
      this.boxFlaps.push({
        node,
        axis: spec.axis,
        restAngle: rad,
        closedAngle: closedRad,
        angle: rad,
        vel: 0,
        phase: spec.phase,
        kickSign: spec.kickSign,
      });
    }
    if (this.boxFlaps.length > 0) {
      const clonedByOrig = new Map<THREE.Material, THREE.MeshStandardMaterial>();
      asset.modelRoot.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        let meshOnlyTape = false;
        const mapOne = (mat: THREE.Material): THREE.Material => {
          const existing = clonedByOrig.get(mat);
          if (existing) {
            if (existing.color) {
              const { r, g, b } = existing.color;
              if (r > 0.85 && g > 0.65 && b < 0.4) meshOnlyTape = true;
            }
            return existing;
          }
          const std = mat.clone() as THREE.MeshStandardMaterial;
          if (!std.isMeshStandardMaterial) return mat;
          clonedByOrig.set(mat, std);
          if (std.map) {
            this.boxLabelMats.push(std);
          } else if (std.color) {
            const { r, g, b } = std.color;
            const isTape = r > 0.85 && g > 0.65 && b < 0.4;
            if (isTape) {
              std.visible = false;
              meshOnlyTape = true;
            } else {
              if (r < 0.35) this.boxInnerMats.push(std);
              else this.boxWallMats.push(std);
            }
          }
          return std;
        };
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map(mapOne);
        } else {
          mesh.material = mapOne(mesh.material);
          if (meshOnlyTape) mesh.visible = false;
        }
      });
    }

    // Detect shopping cart wheels and body for side-facing driving & physical wheel spin
    if (this.manifest.id === 'mini_shopping_cart') {
      this.cartBody = asset.modelRoot.getObjectByName('cart_body') ?? null;
      if (this.cartBody) {
        this.cartBodyBaseRotX = this.cartBody.rotation.x;
      }
      for (const wName of ['wheel_fl', 'wheel_fr', 'wheel_bl', 'wheel_br']) {
        const w = asset.modelRoot.getObjectByName(wName);
        if (w) this.cartWheels.push(w);
      }
      // Default sideways facing right so it is immediately ready to drive left/right
      this.cartYaw = Math.PI / 2;
      this.cartTargetYaw = Math.PI / 2;
      this.asset.root.rotation.y = this.cartYaw;
    }

    // Detect holiday trees (both finished all-in-one & DIY trees) and wire lights, VFX, & DIY controls
    const canonTreeId = this.canonicalId();
    const treePotCeramic = asset.modelRoot.getObjectByName('Pot_Ceramic') ?? null;
    const treePotWood = asset.modelRoot.getObjectByName('Pot_Wood') ?? null;
    const treeStarTop = asset.modelRoot.getObjectByName('DECO_StarTop') ?? null;
    const treeTopBow = asset.modelRoot.getObjectByName('DECO_TopBow') ?? null;
    const treeBaubles = asset.modelRoot.getObjectByName('DECO_Baubles');
    const treeLights = asset.modelRoot.getObjectByName('DECO_Lights');
    const treeGarland = asset.modelRoot.getObjectByName('DECO_Garland');
    const treeBows = asset.modelRoot.getObjectByName('DECO_Bows');
    const treeBells = asset.modelRoot.getObjectByName('DECO_Bells');
    const treeGifts = asset.modelRoot.getObjectByName('DECO_Gifts');
    const treeTemplateBow = asset.modelRoot.getObjectByName('TEMPLATE_Bow') ?? null;
    const treeTemplateBells = asset.modelRoot.getObjectByName('TEMPLATE_Bells') ?? null;
    const treeTemplateStar = asset.modelRoot.getObjectByName('TEMPLATE_Star') ?? null;
    const isDiyTree = Boolean(treePotCeramic || treePotWood || treeBaubles || treeStarTop || treeTemplateBow);
    if (isDiyTree || canonTreeId === 'xmas_tree' || canonTreeId.startsWith('xmas_tree_')) {
      this.isHolidayTree = true;
      this.hasTreeDecor = isDiyTree;
      this.treeRoot = asset.modelRoot.getObjectByName('Tree_Root') ?? asset.modelRoot;
      this.treeFoliage = asset.modelRoot.getObjectByName('Tree_Foliage') ?? null;
      this.treePotCeramic = treePotCeramic;
      this.treePotWood = treePotWood;
      this.treeStarTop = treeStarTop;
      this.treeTopBow = treeTopBow;
      this.treeDecoGroups = {
        baubles: treeBaubles,
        lights: treeLights,
        garland: treeGarland,
        bows: treeBows,
        bells: treeBells,
        gifts: treeGifts,
      };
      this.treeTemplateBow = treeTemplateBow;
      this.treeTemplateBells = treeTemplateBells;
      this.treeTemplateStar = treeTemplateStar;
      if (this.treeTemplateBow) this.treeTemplateBow.visible = false;
      if (this.treeTemplateBells) this.treeTemplateBells.visible = false;
      if (this.treeTemplateStar) this.treeTemplateStar.visible = false;

      const glowTex = createRadialGlowTexture(32);
      this.treeGlowTexture = glowTex;

      // Clone fairy bulb and topper star materials per instance & anchor per-decoration glow halos
      const origTreeGlowMats = new Set<THREE.Material>();
      let fairyIdx = 0;
      const cloneTreeGlow = (
        root: THREE.Object3D,
        onClone: (std: THREE.MeshStandardMaterial) => void,
      ) => {
        root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh || !mesh.material) return;
          const mapOne = (m: THREE.Material): THREE.Material => {
            if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m;
            origTreeGlowMats.add(m);
            const copy = m.clone() as THREE.MeshStandardMaterial;
            onClone(copy);
            return copy;
          };
          mesh.material = Array.isArray(mesh.material) ? mesh.material.map(mapOne) : mapOne(mesh.material);
        });
      };
      for (const glowNode of asset.nodes.glows) {
        if (glowNode.name.startsWith('GLOW_Fairy')) {
          const phase = fairyIdx * 1.05;
          fairyIdx += 1;
          cloneTreeGlow(glowNode, (std) => {
            this.treeFairyGlows.push({
              material: std,
              baseColor: std.color.clone(),
              baseEmissive: std.emissive.clone(),
              baseIntensity: std.emissiveIntensity ?? 2.2,
              phase,
            });
          });
          const bulbHalo = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: glowTex,
              color: 0xffe49e,
              transparent: true,
              opacity: 0.78,
              depthWrite: false,
              blending: THREE.NormalBlending,
            }),
          );
          bulbHalo.name = 'Fairy_Glow_Halo';
          bulbHalo.scale.setScalar(0.095);
          glowNode.add(bulbHalo);
          this.treeFairyHalos.push({ sprite: bulbHalo, baseScale: 0.095, phase });
        } else if (glowNode.name === 'GLOW_StarTop') {
          cloneTreeGlow(glowNode, (std) => {
            this.treeStarGlows.push({
              material: std,
              baseEmissive: std.emissive.clone(),
              baseIntensity: std.emissiveIntensity ?? 0.42,
            });
          });
        }
      }
      if (origTreeGlowMats.size > 0) {
        for (let gi = this.glows.length - 1; gi >= 0; gi -= 1) {
          if (origTreeGlowMats.has(this.glows[gi].material)) {
            this.glows.splice(gi, 1);
          }
        }
      }

      // Attach golden topper star halo & local star light directly on the star tip (outside tree body)
      const starHaloParent = this.treeStarTop ?? this.treeRoot;
      const starHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xffe48a,
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
          blending: THREE.NormalBlending,
        }),
      );
      starHalo.name = 'Star_Glow_Halo';
      const starHaloScale = this.treeStarTop ? 0.48 : 0.46;
      starHalo.scale.setScalar(starHaloScale);
      starHalo.position.set(0, this.treeStarTop ? 0.095 : 1.14, this.treeStarTop ? 0.03 : 0.04);
      starHaloParent.add(starHalo);
      this.treeStarHalo = starHalo;
      this.treeStarHaloBaseScale = starHaloScale;

      const starLight = new THREE.PointLight(0xffd670, 1.35, 1.9, 1.7);
      starLight.name = 'Star_PointLight';
      starLight.position.set(0, this.treeStarTop ? 0.14 : 1.18, this.treeStarTop ? 0.14 : 0.18);
      starHaloParent.add(starLight);
      this.treeStarLight = starLight;

      // Gentle front fill light positioned outside the canopy so front ornaments catch warm highlights
      const warmLight = new THREE.PointLight(0xffc966, 0.42, 1.7, 1.8);
      warmLight.position.set(0, 0.54, 0.58);
      this.treeRoot.add(warmLight);
      this.treeWarmLight = warmLight;

      const vfxGroup = new THREE.Group();
      vfxGroup.name = 'Tree_VFX';
      this.treeRoot.add(vfxGroup);
      this.treeVfxGroup = vfxGroup;

      if (isDiyTree) {
        const clonedPot = new Map<THREE.Material, THREE.MeshStandardMaterial>();
        const clonedBauble = new Map<THREE.Material, THREE.MeshStandardMaterial>();
        const cloneMat = (
          mat: THREE.Material,
          cache: Map<THREE.Material, THREE.MeshStandardMaterial>,
          bucket: THREE.MeshStandardMaterial[],
        ): THREE.Material => {
          if (!(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) return mat;
          let copy = cache.get(mat);
          if (!copy) {
            copy = mat.clone() as THREE.MeshStandardMaterial;
            cache.set(mat, copy);
            bucket.push(copy);
          }
          return copy;
        };
        if (this.treePotCeramic) {
          this.treePotCeramic.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh || !mesh.material) return;
            const mapPot = (m: THREE.Material) =>
              m.name.startsWith('Tree_PotCeramicMat')
                ? cloneMat(m, clonedPot, this.treePotMats)
                : m;
            mesh.material = Array.isArray(mesh.material)
              ? mesh.material.map(mapPot)
              : mapPot(mesh.material);
          });
        }
        if (treeBaubles) {
          treeBaubles.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh || !mesh.material) return;
            const mapBauble = (m: THREE.Material) => {
              if (m.name.startsWith('Tree_BaubleMat_A')) return cloneMat(m, clonedBauble, this.treeBaubleMatsA);
              if (m.name.startsWith('Tree_BaubleMat_B')) return cloneMat(m, clonedBauble, this.treeBaubleMatsB);
              if (m.name.startsWith('Tree_BaubleMat_C')) return cloneMat(m, clonedBauble, this.treeBaubleMatsC);
              return m;
            };
            mesh.material = Array.isArray(mesh.material)
              ? mesh.material.map(mapBauble)
              : mapBauble(mesh.material);
          });
        }

        const customGroup = new THREE.Group();
        customGroup.name = 'Custom_Tree_Decor';
        this.treeRoot.add(customGroup);
        this.customTreeDecoGroup = customGroup;
      }

      this.setTreeDecor(DEFAULT_TREE_DECOR_CONFIG);
    }

    // Start at rest pose (animate only on interaction, impact, or movement)
  }

  private kickBoxFlaps(strength: number): void {
    for (const f of this.boxFlaps) {
      f.vel += f.kickSign * 4.2 * strength;
    }
  }

  private canonicalId(): string {
    return this.manifest.id.replace(/^workshop[_-]/, '');
  }

  public getActiveHook(): SmartObjectAnimationHook | null {
    return this.activeHook;
  }

  public getActiveClipName(): string | null {
    return this.activeClipName;
  }

  public setAutoIdle(enabled: boolean): void {
    this.autoIdle = enabled;
  }

  public getIdleClip(): string | null {
    const manifestIdle = this.manifest.animations.onIdle;
    if (manifestIdle && this.actions.has(manifestIdle)) return manifestIdle;
    const id = this.canonicalId();
    const treeOrSame = id.startsWith('xmas_tree_') ? 'xmas_tree' : id;
    const preferred: Record<string, string> = {
      xmas_gift_box: 'Star_Spring_Bob',
      newyear_popper: 'Popper_Wiggle_Idle',
      xmas_tree: 'Tree_Twinkle_Sway',
      newyear_table: 'Table_Lantern_Sway',
    };
    const named = preferred[treeOrSame];
    return named && this.actions.has(named) ? named : null;
  }

  public startIdle(): boolean {
    const clip = this.getIdleClip();
    if (!clip) return false;
    this.pendingLoopClip = null;
    this.pendingLoopHook = null;
    return this.playClip(clip, 'onIdle', true);
  }

  private getOccupancyLoopClip(): string | null {
    const id = this.canonicalId();
    if (this.boxFlaps.length > 0 || id === 'cardboard_box') return null;
    if (id === 'cat_tree') return this.actions.has('Dangle_Play') ? 'Dangle_Play' : null;
    if (id === 'plush_pet_bed') return this.actions.has('Cozy_Breathe') ? 'Cozy_Breathe' : null;
    if (id === 'retro_boombox') return this.actions.has('Music_Vibe') ? 'Music_Vibe' : null;
    if (id === 'xmas_tree' || id.startsWith('xmas_tree_')) return this.actions.has('Tree_Twinkle_Sway') ? 'Tree_Twinkle_Sway' : null;
    if (id === 'newyear_table') return this.actions.has('Table_Lantern_Sway') ? 'Table_Lantern_Sway' : null;
    if (id === 'giant_keycap' || id === 'plastic_chair' || id === 'mini_shopping_cart' || id === 'traffic_cone') {
      return null;
    }
    const loop = this.manifest.animations.onInteractLoop;
    return loop && this.actions.has(loop) ? loop : null;
  }

  private getReactionClip(): string | null {
    const id = this.canonicalId();
    const lookupId = id.startsWith('xmas_tree_') ? 'xmas_tree' : id;
    if (id === 'giant_keycap' || this.boxFlaps.length > 0 || id === 'cardboard_box') return null;
    const preferred: Record<string, string> = {
      cat_tree: 'Tree_Wobble',
      plush_pet_bed: 'Cushion_Squish',
      plastic_chair: 'Chair_Wobble',
      mini_shopping_cart: 'Stop_Tilt',
      retro_boombox: 'Bass_Drop_Hop',
      traffic_cone: 'Dizzy_Spin',
      xmas_tree: 'Tree_Jingle_Shake',
      newyear_table: 'Table_Lantern_Sway',
      xmas_gift_box: 'Gift_Pop_Burst',
      newyear_popper: 'Party_Confetti_Pop',
    };
    const named = preferred[lookupId];
    if (named && this.actions.has(named)) return named;
    const fallback = this.manifest.animations.onInteractStart ?? this.manifest.animations.onImpact;
    return fallback && this.actions.has(fallback) ? fallback : null;
  }

  private clearActiveAction(): void {
    if (this.activeAction) {
      this.activeAction.fadeOut(CROSSFADE_SEC);
      this.activeAction = null;
    }
    this.activeHook = null;
    this.activeClipName = null;
  }

  private onMixerFinished = (event: { action: THREE.AnimationAction }) => {
    if (this.disposed) return;
    if (this.pendingLoopClip && this.interacting) {
      const loopClip = this.pendingLoopClip;
      const loopHook = this.pendingLoopHook ?? 'onInteractLoop';
      this.pendingLoopClip = null;
      this.pendingLoopHook = null;
      this.playClip(loopClip, loopHook, true);
      return;
    }
    if (this.interacting) {
      const loopClip = this.getOccupancyLoopClip();
      if (loopClip) {
        this.playClip(loopClip, 'onInteractLoop', true);
        return;
      }
    }
    if (this.autoIdle) {
      const idleClip = this.getIdleClip();
      if (idleClip) {
        this.playClip(idleClip, 'onIdle', true);
        return;
      }
    }
    if (this.activeAction === event.action) {
      this.clearActiveAction();
    }
  };

  // ---------------------------------------------------------------------------
  // Slot Reservations
  // ---------------------------------------------------------------------------

  public isSlotFree(socketName: string): boolean {
    if (!this.asset.nodes.sockets.has(socketName)) return false;
    return (this.slotReservations.get(socketName) ?? null) === null;
  }

  public getReservedPet(socketName: string): string | null {
    return this.slotReservations.get(socketName) ?? null;
  }

  public reserveSlot(socketName: string, petId: string): boolean {
    if (!this.asset.nodes.sockets.has(socketName)) return false;
    const current = this.slotReservations.get(socketName) ?? null;
    if (current !== null && current !== petId) return false;
    // SOCKET_GRAB_0 locks the whole item if any other grab/sit slot is held
    if (socketName.startsWith('SOCKET_GRAB_')) {
      for (const occupant of Array.from(this.slotReservations.values())) {
        if (occupant !== null && occupant !== petId) return false;
      }
    }
    this.slotReservations.set(socketName, petId);
    return true;
  }

  public releaseSlot(socketName: string, petId?: string): void {
    if (!this.slotReservations.has(socketName)) return;
    const current = this.slotReservations.get(socketName);
    if (!petId || current === petId) {
      this.slotReservations.set(socketName, null);
    }
  }

  public releasePet(petId: string): string[] {
    const released: string[] = [];
    this.slotReservations.forEach((occupant, socketName) => {
      if (occupant === petId) {
        this.slotReservations.set(socketName, null);
        released.push(socketName);
      }
    });
    if (released.length > 0 && this.activePetCount() === 0) {
      this.playHook('onInteractEnd');
    }
    return released;
  }

  public forceReleaseAllPets(): Array<{ petId: string; socketName: string }> {
    const released: Array<{ petId: string; socketName: string }> = [];
    this.slotReservations.forEach((occupant, socketName) => {
      if (occupant !== null) {
        released.push({ petId: occupant, socketName });
        this.slotReservations.set(socketName, null);
      }
    });
    if (released.length > 0) {
      this.playHook('onIdle');
    }
    return released;
  }

  public activePetCount(): number {
    let count = 0;
    this.slotReservations.forEach((occupant) => {
      if (occupant !== null) count++;
    });
    return count;
  }

  // ---------------------------------------------------------------------------
  // Socket World Transform Lookup
  // ---------------------------------------------------------------------------

  /**
   * Reads the live world-space transform of a `SOCKET_*` node into `out` (or a scratch object).
   * Safe for sockets parented under animated bones/meshes.
   */
  public getSocketWorldTransform(
    socketName: string,
    out?: SocketWorldTransform,
  ): SocketWorldTransform | null {
    const node = this.asset.nodes.sockets.get(socketName);
    if (!node) return null;
    this.asset.root.updateMatrixWorld(true);
    if (out) {
      node.getWorldPosition(out.position);
      node.getWorldQuaternion(out.quaternion);
      return out;
    }
    node.getWorldPosition(this.scratchVec);
    node.getWorldQuaternion(this.scratchQuat);
    return { position: this.scratchVec, quaternion: this.scratchQuat };
  }

  /**
   * Projects a `SOCKET_*` world position into normalized `[0..1]` viewport coordinates
   * for 2D desktop-pet overlay alignment.
   */
  public getSocketNormalizedScreenPos(
    socketName: string,
    camera: THREE.Camera,
  ): { nx: number; ny: number } | null {
    const node = this.asset.nodes.sockets.get(socketName);
    if (!node) return null;
    this.asset.root.updateMatrixWorld(true);
    node.getWorldPosition(this.scratchProj);
    this.scratchProj.project(camera);
    return {
      nx: (this.scratchProj.x + 1) * 0.5,
      ny: (1 - this.scratchProj.y) * 0.5,
    };
  }

  // ---------------------------------------------------------------------------
  // Animations & Triggers
  // ---------------------------------------------------------------------------

  public playHook(hook: SmartObjectAnimationHook, overrideClipName?: string | null): boolean {
    const clipName = overrideClipName ?? this.manifest.animations[hook];
    if (!clipName) return false;
    const loop = hook === 'onIdle' || hook === 'onInteractLoop' || hook === 'onMove';
    if (hook === 'onInteractStart') {
      this.pendingLoopClip = this.manifest.animations.onInteractLoop ?? null;
      this.pendingLoopHook = 'onInteractLoop';
    } else {
      this.pendingLoopClip = null;
      this.pendingLoopHook = null;
    }
    return this.playClip(clipName, hook, loop);
  }

  public playClip(
    clipName: string,
    hook: SmartObjectAnimationHook = 'onInteractLoop',
    loop = true,
  ): boolean {
    const nextAction = this.actions.get(clipName);
    if (!nextAction) return false;

    this.activeHook = hook;
    this.activeClipName = clipName;
    nextAction.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    nextAction.clampWhenFinished = !loop;
    if (this.activeAction === nextAction) {
      if (!loop || !nextAction.isRunning()) {
        nextAction.reset();
        nextAction.play();
      }
      return true;
    }

    nextAction.reset();

    if (this.activeAction) {
      nextAction.crossFadeFrom(this.activeAction, CROSSFADE_SEC, true);
    }
    nextAction.play();
    this.activeAction = nextAction;
    return true;
  }

  public triggerImpact(strength = 1, impulseX = 0): void {
    if (this.keycapTop) {
      this.keycapVel += Math.min(2.6, 1.55 * Math.max(0.5, strength));
      this.glowPulseTimer = 0.45;
      return;
    }
    if (this.boxFlaps.length > 0) {
      this.kickBoxFlaps(Math.min(1.8, Math.max(0.6, strength)));
      this.squashTimer = 0.32;
      this.squashStrength = Math.min(1.4, Math.max(0.5, strength));
      return;
    }
    const reaction = this.getReactionClip();
    if (reaction) {
      this.pendingLoopClip = this.interacting ? this.getOccupancyLoopClip() : null;
      this.pendingLoopHook = 'onInteractLoop';
      this.playClip(reaction, 'onImpact', false);
    } else {
      this.playHook('onImpact');
    }
    if (this.manifest.physics.squashOnImpact) {
      this.squashTimer = 0.32;
      this.squashStrength = Math.min(1.6, Math.max(0.4, strength));
    }
    this.glowPulseTimer = 0.45;
    this.applySpringImpulse(impulseX || (Math.random() > 0.5 ? 6 : -6), 3);
  }

  public triggerPetInteract(clipOverride?: string | null, dir: -1 | 1 = 1, loop = false): void {
    if (this.keycapTop) {
      this.keycapVel += 1.45;
      this.glowPulseTimer = 0.5;
      return;
    }
    if (this.boxFlaps.length > 0 && !clipOverride) {
      this.kickBoxFlaps(1.0);
      this.wobbleTimer = 0.42;
      this.wobbleDir = dir;
      return;
    }
    if (clipOverride) {
      this.playClip(clipOverride, 'onInteractLoop', loop);
    } else {
      const reaction = this.getReactionClip();
      if (reaction) {
        this.pendingLoopClip = this.interacting ? this.getOccupancyLoopClip() : null;
        this.pendingLoopHook = 'onInteractLoop';
        this.playClip(reaction, 'onInteractStart', false);
      } else {
        const loopClip = this.getOccupancyLoopClip();
        if (loopClip) this.playClip(loopClip, 'onInteractLoop', loop);
      }
    }
    if (this.manifest.physics.wobbleOnPetInteract) {
      this.wobbleTimer = 0.42;
      this.wobbleDir = dir;
    }
    this.glowPulseTimer = 0.6;
    this.applySpringImpulse(dir * 5, 2.5);
  }

  public setCartFacing(facing: 'front' | 'left' | 'right', immediate = false): void {
    if (this.cartWheels.length === 0 && this.manifest.id !== 'mini_shopping_cart') return;
    const target = facing === 'right' ? Math.PI / 2 : facing === 'left' ? -Math.PI / 2 : 0;
    this.cartTargetYaw = target;
    if (immediate) {
      this.cartYaw = target;
      this.asset.root.rotation.y = target;
    }
  }

  public driveCart(deltaUnits: number): void {
    if (this.cartWheels.length === 0) return;
    // Project screen X motion onto the cart's current forward axis (+Z in local cart space)
    const forwardSign = this.cartTargetYaw > 0.2 ? 1 : this.cartTargetYaw < -0.2 ? -1 : 1;
    const forwardDelta = deltaUnits * forwardSign;
    const wheelRadius = 0.12;
    const dTheta = forwardDelta / wheelRadius;
    for (const w of this.cartWheels) {
      w.rotation.x += dTheta;
    }
    this.cartTiltTarget = Math.max(-0.08, Math.min(0.08, -forwardDelta * 0.45));
  }

  public setBoxClosed(closed: boolean, immediate = false): void {
    if (this.boxFlaps.length === 0) return;
    if (this.boxClosed !== closed) {
      this.boxClosed = closed;
      if (!immediate) this.kickBoxFlaps(0.7);
    }
    if (immediate) {
      for (const f of this.boxFlaps) {
        f.angle = closed ? f.closedAngle : f.restAngle;
        f.vel = 0;
        if (f.axis === 'x') f.node.rotation.set(f.angle, 0, 0);
        else f.node.rotation.set(0, 0, f.angle);
      }
    }
  }

  public setBoxStyle(options: { labelText?: string; labelColor?: string; texture?: BoxTextureId }): void {
    if (this.boxFlaps.length === 0) return;
    const texId: BoxTextureId = options.texture ?? 'kraft';
    const labelText = (options.labelText ?? '').trim().slice(0, 24) || 'CAT BOX';
    const labelHex = options.labelColor || '#f97316';

    const palette: Record<BoxTextureId, { wall: string; inner: string; accent: string }> = {
      kraft: { wall: '#c68b59', inner: '#6e4323', accent: '#b57845' },
      'pastel-pink': { wall: '#f4b8c8', inner: '#b8768b', accent: '#fce2ea' },
      mint: { wall: '#a7dfc8', inner: '#5a947d', accent: '#daf5ea' },
      'dark-crate': { wall: '#3d424e', inner: '#20242c', accent: '#2b303a' },
      'wood-crate': { wall: '#b57f4b', inner: '#684322', accent: '#8c5d32' },
    };
    const colors = palette[texId] ?? palette.kraft;

    if (typeof document !== 'undefined') {
      // 1. Box texture canvas
      const wCanvas = document.createElement('canvas');
      wCanvas.width = 256;
      wCanvas.height = 256;
      const wCtx = wCanvas.getContext('2d');
      if (wCtx) {
        wCtx.fillStyle = colors.wall;
        wCtx.fillRect(0, 0, 256, 256);
        if (texId === 'pastel-pink') {
          wCtx.fillStyle = colors.accent;
          for (let y = 16; y < 256; y += 36) {
            for (let x = ((y / 36) % 2) * 18 + 16; x < 256; x += 36) {
              wCtx.beginPath();
              wCtx.arc(x, y, 5.5, 0, Math.PI * 2);
              wCtx.fill();
            }
          }
        } else if (texId === 'mint') {
          wCtx.fillStyle = colors.accent;
          for (let x = 0; x < 256; x += 24) {
            wCtx.fillRect(x, 0, 8, 256);
          }
        } else if (texId === 'wood-crate') {
          wCtx.fillStyle = colors.accent;
          for (let y = 0; y < 256; y += 42) {
            wCtx.fillRect(0, y, 256, 3);
          }
          wCtx.globalAlpha = 0.25;
          for (let y = 8; y < 256; y += 14) {
            wCtx.fillRect(0, y, 256, 2);
          }
          wCtx.globalAlpha = 1;
        } else {
          // Corrugated lines for kraft / dark-crate
          wCtx.fillStyle = colors.accent;
          wCtx.globalAlpha = 0.35;
          for (let y = 0; y < 256; y += 6) {
            wCtx.fillRect(0, y, 256, 2);
          }
          wCtx.globalAlpha = 1;
        }
        const nextWallTex = new THREE.CanvasTexture(wCanvas);
        nextWallTex.wrapS = THREE.RepeatWrapping;
        nextWallTex.wrapT = THREE.RepeatWrapping;
        nextWallTex.colorSpace = THREE.SRGBColorSpace;
        nextWallTex.needsUpdate = true;
        this.boxWallTexture?.dispose();
        this.boxWallTexture = nextWallTex;
        for (const m of this.boxWallMats) {
          m.map = nextWallTex;
          m.color.set('#ffffff');
          m.needsUpdate = true;
        }
      }

      // 2. Custom Label canvas (glTF UV uses flipY = false)
      const lCanvas = document.createElement('canvas');
      lCanvas.width = 256;
      lCanvas.height = 192;
      const lCtx = lCanvas.getContext('2d');
      if (lCtx) {
        lCtx.fillStyle = '#ffffff';
        lCtx.fillRect(0, 0, 256, 192);
        lCtx.strokeStyle = labelHex;
        lCtx.lineWidth = 8;
        lCtx.strokeRect(12, 12, 232, 168);

        // Paw emblem on left
        lCtx.fillStyle = labelHex;
        lCtx.beginPath();
        lCtx.ellipse(54, 82, 15, 12, 0, 0, Math.PI * 2);
        lCtx.fill();
        for (const [tx, ty] of [[38, 60], [50, 52], [63, 53], [73, 62]]) {
          lCtx.beginPath();
          lCtx.arc(tx, ty, 5, 0, Math.PI * 2);
          lCtx.fill();
        }

        // Barcode on top-right
        lCtx.fillStyle = '#1f2937';
        let bx = 104;
        const bars = [4, 2, 6, 2, 3, 5, 2, 4, 2, 6, 3, 2, 5, 3, 2, 4];
        for (let i = 0; i < bars.length; i++) {
          if (i % 2 === 0) lCtx.fillRect(bx, 34, bars[i] * 2.1, 48);
          bx += bars[i] * 2.2 + 2;
        }

        // Bold custom label text along bottom
        lCtx.fillStyle = labelHex;
        const fontPx = labelText.length > 14 ? 22 : labelText.length > 9 ? 28 : 34;
        lCtx.font = `800 ${fontPx}px system-ui, -apple-system, sans-serif`;
        lCtx.textAlign = 'center';
        lCtx.textBaseline = 'middle';
        lCtx.fillText(labelText, 128, 134, 212);

        const nextLabelTex = new THREE.CanvasTexture(lCanvas);
        nextLabelTex.flipY = true;
        nextLabelTex.colorSpace = THREE.SRGBColorSpace;
        nextLabelTex.needsUpdate = true;
        this.boxLabelTexture?.dispose();
        this.boxLabelTexture = nextLabelTex;
        for (const m of this.boxLabelMats) {
          m.map = nextLabelTex;
          m.color.set('#ffffff');
          m.needsUpdate = true;
        }
      }
    } else {
      for (const m of this.boxWallMats) {
        m.color.set(colors.wall);
        m.needsUpdate = true;
      }
      for (const m of this.boxLabelMats) {
        m.color.set(labelHex);
        m.needsUpdate = true;
      }
    }

    for (const m of this.boxInnerMats) {
      m.color.set(colors.inner);
      m.needsUpdate = true;
    }
  }

  public setManualPressed(pressed: boolean): void {
    const wasPressed = this.manualPressed;
    this.manualPressed = pressed;
    if (!this.keycapTop) return;
    if (pressed) {
      // Snap immediately into the downstroke so even ultra-rapid clicks visibly bottom out in sync with the audio
      this.keycapPress = Math.max(this.keycapPress, 0.075);
      this.keycapVel = Math.max(this.keycapVel, 2.6);
      this.keycapMinHold = 0.045;
      this.glowPulseTimer = 0.45;
      this.applyKeycapPose();
    } else if (wasPressed && this.keycapMinHold <= 0) {
      this.keycapVel = Math.min(this.keycapVel, -1.2);
    }
  }

  private applyKeycapPose(): void {
    if (!this.keycapTop) return;
    this.keycapTop.position.y = this.keycapBaseY - this.keycapPress;
    const ledBoost = 1 + Math.max(0, Math.min(1, this.keycapPress / 0.145)) * 0.7;
    for (const led of this.keycapLeds) {
      led.node.scale.set(
        led.baseScale.x * ledBoost,
        led.baseScale.y * ledBoost,
        led.baseScale.z * ledBoost,
      );
    }
  }

  public setKeycapColors(capColor?: string, switchColor?: string): void {
    if (capColor && this.keycapCapMats.length > 0) {
      for (const m of this.keycapCapMats) {
        m.color.set(capColor);
      }
    }
    if (switchColor) {
      for (const m of this.keycapSwitchStemMats) {
        m.color.set(switchColor);
      }
      if (this.keycapSwitchCollarMats.length > 0) {
        const tinted = new THREE.Color('#f0f5f7').lerp(new THREE.Color(switchColor), 0.42);
        for (const m of this.keycapSwitchCollarMats) {
          m.color.copy(tinted);
        }
      }
      for (const m of this.keycapUndersideGlowMats) {
        m.color.set(switchColor);
        m.emissive.set(switchColor);
      }
    }
  }

  public setInteracting(active: boolean, dir: -1 | 1 = 1): void {
    const wasInteracting = this.interacting;
    this.interacting = active;
    if (this.keycapTop) {
      if (active && !wasInteracting) {
        this.keycapPress = Math.max(this.keycapPress, 0.065);
        this.keycapVel = Math.max(this.keycapVel, 2.2);
        this.applyKeycapPose();
      } else if (!active && wasInteracting) {
        this.keycapVel = Math.min(this.keycapVel, -1.2);
      }
      this.glowPulseTimer = active ? 0.6 : 0.25;
      return;
    }
    if (this.boxFlaps.length > 0) {
      if (active && !wasInteracting) {
        this.boxFlapClock = 0;
        this.kickBoxFlaps(1.3);
        this.squashTimer = 0.32;
        this.squashStrength = 0.9;
      } else if (!active && wasInteracting) {
        this.kickBoxFlaps(1.1);
      }
      return;
    }
    if (active) {
      const reaction = this.getReactionClip();
      const loopClip = this.getOccupancyLoopClip();
      if (reaction && reaction !== loopClip) {
        this.pendingLoopClip = loopClip;
        this.pendingLoopHook = 'onInteractLoop';
        this.playClip(reaction, 'onInteractStart', false);
      } else if (loopClip) {
        this.pendingLoopClip = null;
        this.playClip(loopClip, 'onInteractLoop', true);
      } else if (reaction) {
        this.pendingLoopClip = null;
        this.playClip(reaction, 'onInteractStart', false);
      }
      if (this.manifest.physics.wobbleOnPetInteract) {
        this.wobbleTimer = 0.42;
        this.wobbleDir = dir;
      }
      this.glowPulseTimer = 0.6;
      this.applySpringImpulse(dir * 5, 2.5);
    } else {
      this.pendingLoopClip = null;
      this.pendingLoopHook = null;
      if (wasInteracting && this.manifest.id === 'cardboard_box' && this.actions.has('Pet_Dive_In')) {
        // Flaps bounce once as the pet leaps out, then settle cleanly to rest.
        this.playClip('Pet_Dive_In', 'onInteractEnd', false);
      } else if (!this.playHook('onInteractEnd')) {
        this.clearActiveAction();
      }
    }
  }

  public onDragStart(): Array<{ petId: string; socketName: string }> {
    this.applySpringImpulse(4, 2);
    if (!this.manifest.placement.carryPetsWhenDragged) {
      return this.forceReleaseAllPets();
    }
    return [];
  }

  public applySpringImpulse(vx: number, vz: number): void {
    for (const s of this.springs) {
      s.velX += vx;
      s.velZ += vz;
    }
    for (const h of this.hinges) {
      h.velX += vx * 0.65;
      h.velZ += vz * 0.65;
    }
  }

  // ---------------------------------------------------------------------------
  // Per-Frame Update (Zero Allocations)
  // ---------------------------------------------------------------------------

  public update(dtSeconds: number, horizontalSpeedUnits = 0, deltaGroundX = 0): void {
    if (this.disposed || dtSeconds <= 0) return;
    const dt = Math.min(dtSeconds, 0.05);

    // 1. Velocity-scaled onMove
    const moveClip = this.manifest.animations.onMove;
    if (moveClip && Math.abs(horizontalSpeedUnits) > 0.02) {
      if (this.activeHook !== 'onMove' && this.activeHook !== 'onImpact') {
        this.playHook('onMove');
      }
      const vRef = this.manifest.animations.moveReferenceSpeed || 1.2;
      const targetSpeed = Math.min(2.5, Math.max(0, Math.abs(horizontalSpeedUnits) / vRef));
      this.moveAnimSpeed += (targetSpeed - this.moveAnimSpeed) * Math.min(1, dt * 12);
      if (this.activeHook === 'onMove' && this.activeAction) {
        this.activeAction.timeScale = this.moveAnimSpeed;
      }
    } else if (this.activeHook === 'onMove' && this.activeAction) {
      this.moveAnimSpeed += (0 - this.moveAnimSpeed) * Math.min(1, dt * 8);
      this.activeAction.timeScale = this.moveAnimSpeed;
      if (this.moveAnimSpeed < 0.03) {
        this.activeAction.timeScale = 1;
        this.clearActiveAction();
      }
    }

    this.mixer.update(dt);

    // 1b. Physical mechanical keycap switch spring (depresses under pet weight, user clicks & landing impacts)
    if (this.keycapTop) {
      if (this.keycapMinHold > 0) {
        this.keycapMinHold = Math.max(0, this.keycapMinHold - dt);
      }
      const heldDown = this.interacting || this.manualPressed || this.keycapMinHold > 0;
      const targetPress = heldDown ? 0.15 : 0;
      // Snappy mechanical switch return spring so rapid clicks bottom out and rebound cleanly up to 15+ cps
      const stiffness = 520;
      const damping = 28;
      const accel = stiffness * (targetPress - this.keycapPress) - damping * this.keycapVel;
      this.keycapVel += accel * dt;
      this.keycapPress += this.keycapVel * dt;
      if (this.keycapPress > 0.175) {
        this.keycapPress = 0.175;
        if (this.keycapVel > 0) this.keycapVel *= -0.15;
      } else if (this.keycapPress < -0.015) {
        this.keycapPress = -0.015;
        if (this.keycapVel < 0) this.keycapVel = 0;
      }
      if (!heldDown && Math.abs(this.keycapPress) < 0.0005 && Math.abs(this.keycapVel) < 0.002) {
        this.keycapPress = 0;
        this.keycapVel = 0;
      }
      this.applyKeycapPose();
    }

    // 1c. Physical cardboard box flap hinges (wide open vs closed lid)
    if (this.boxFlaps.length > 0) {
      this.boxFlapClock += dt;
      const stiffness = 92;
      const damping = 9.5;
      for (const f of this.boxFlaps) {
        const baseTarget = this.boxClosed ? f.closedAngle : f.restAngle;
        const rustle = this.interacting && !this.boxClosed ? Math.sin(this.boxFlapClock * 4.2 + f.phase) * 0.14 : 0;
        const target = baseTarget + rustle;
        const accel = stiffness * (target - f.angle) - damping * f.vel;
        f.vel += accel * dt;
        f.angle += f.vel * dt;
        if (!this.interacting && Math.abs(f.angle - baseTarget) < 0.001 && Math.abs(f.vel) < 0.005) {
          f.angle = baseTarget;
          f.vel = 0;
        }
        if (f.axis === 'x') {
          f.node.rotation.set(f.angle, 0, 0);
        } else {
          f.node.rotation.set(0, 0, f.angle);
        }
      }
    }

    // 1d. Shopping cart smooth side-facing rotation & drive tilt damping
    if (this.cartWheels.length > 0 || this.manifest.id === 'mini_shopping_cart') {
      const yawDiff = this.cartTargetYaw - this.cartYaw;
      if (Math.abs(yawDiff) > 0.002) {
        this.cartYaw += yawDiff * Math.min(1, dt * 14);
      } else {
        this.cartYaw = this.cartTargetYaw;
      }
      this.asset.root.rotation.y = this.cartYaw;
      if (this.cartBody) {
        this.cartTilt += (this.cartTiltTarget - this.cartTilt) * Math.min(1, dt * 14);
        this.cartTiltTarget *= Math.max(0, 1 - dt * 10);
        if (Math.abs(this.cartTilt) < 0.0005 && Math.abs(this.cartTiltTarget) < 0.0005) {
          this.cartTilt = 0;
          this.cartTiltTarget = 0;
        }
        this.cartBody.rotation.x = this.cartBodyBaseRotX + this.cartTilt;
      }
    }

    // 2. WHEEL_* rotation: Δθ = Δd / r
    if (this.asset.nodes.wheels.length > 0 && Math.abs(deltaGroundX) > 0.0001) {
      const r = this.manifest.physics.rollRadius || 0.25;
      const dTheta = deltaGroundX / r;
      for (const wheel of this.asset.nodes.wheels) {
        wheel.rotation.x += dTheta;
      }
    }

    // 3. SPRING_* & HINGE_* damped spring solver (skip nodes actively driven by glTF animation tracks)
    const skipSpringNodes = this.activeAction?.isRunning() ? this.animatedNodeNames : undefined;
    this.stepSprings(this.springs, dt, 95, 7.5, 0.45, skipSpringNodes);
    this.stepSprings(this.hinges, dt, 70, 9.0, 0.35, skipSpringNodes);

    // 4. GLOW_* pulse
    if (this.glows.length > 0) {
      if (this.glowPulseTimer > 0) {
        this.glowPulseTimer = Math.max(0, this.glowPulseTimer - dt);
      }
      const pulse = this.glowPulseTimer > 0
        ? 1 + Math.sin((this.glowPulseTimer / 0.6) * Math.PI) * 1.4
        : this.activePetCount() > 0
          ? 1.15 + Math.sin(performance.now() * 0.006) * 0.25
          : 1;
      for (const g of this.glows) {
        g.material.emissiveIntensity = g.baseIntensity * pulse;
      }
    }

    // 4b. Holiday tree twinkling fairy lights, star topper halo breathing & ambient 3D VFX
    if (this.isHolidayTree) {
      this.treeVfxClock += dt;
      if (this.treeLightsOn) {
        for (const g of this.treeFairyGlows) {
          g.material.emissiveIntensity =
            g.baseIntensity * (0.72 + 0.35 * Math.sin(this.treeVfxClock * 2.8 + g.phase));
        }
        for (const h of this.treeFairyHalos) {
          h.sprite.scale.setScalar(h.baseScale * (0.85 + 0.25 * Math.sin(this.treeVfxClock * 2.8 + h.phase)));
        }
        const starBreath = Math.sin(this.treeVfxClock * 2.4);
        for (const g of this.treeStarGlows) {
          g.material.emissiveIntensity = Math.max(0.42, g.baseIntensity) * (0.9 + 0.18 * starBreath);
        }
        if (this.treeStarHalo) {
          this.treeStarHalo.scale.setScalar(this.treeStarHaloBaseScale * (0.94 + 0.09 * starBreath));
        }
        if (this.treeStarLight && this.treeStarLight.intensity > 0) {
          this.treeStarLight.intensity = 1.25 + 0.25 * starBreath;
        }
      }
      this.stepTreeVfx(dt);
    }

    // 5. Layer 3 Universal Squash & Wobble
    const baseScale = this.manifest.placement.defaultScale || 1;
    let sx = baseScale;
    let sy = baseScale;
    let sz = baseScale;
    let rotZ = 0;

    if (this.squashTimer > 0) {
      this.squashTimer = Math.max(0, this.squashTimer - dt);
      const t = 1 - this.squashTimer / 0.32;
      const wave = Math.sin(t * Math.PI * 2) * (1 - t) * this.squashStrength;
      sy = baseScale * (1 - 0.18 * wave);
      sx = baseScale * (1 + 0.11 * wave);
      sz = baseScale * (1 + 0.11 * wave);
    }
    if (this.wobbleTimer > 0) {
      this.wobbleTimer = Math.max(0, this.wobbleTimer - dt);
      const t = 1 - this.wobbleTimer / 0.42;
      rotZ = Math.sin(t * Math.PI * 3) * (1 - t) * 0.08 * this.wobbleDir;
    }

    this.asset.root.scale.set(sx, sy, sz);
    this.asset.root.rotation.z = rotZ;
  }

  private stepSprings(
    list: SpringState[],
    dt: number,
    stiffness: number,
    damping: number,
    maxRad: number,
    skipNames?: Set<string>,
  ): void {
    for (const s of list) {
      if (skipNames?.has(s.node.name)) continue;
      if (
        Math.abs(s.angleX) < 0.0005 &&
        Math.abs(s.angleZ) < 0.0005 &&
        Math.abs(s.velX) < 0.001 &&
        Math.abs(s.velZ) < 0.001
      ) {
        continue;
      }
      const ax = -stiffness * s.angleX - damping * s.velX;
      const az = -stiffness * s.angleZ - damping * s.velZ;
      s.velX += ax * dt;
      s.velZ += az * dt;
      s.angleX = Math.max(-maxRad, Math.min(maxRad, s.angleX + s.velX * dt));
      s.angleZ = Math.max(-maxRad, Math.min(maxRad, s.angleZ + s.velZ * dt));
      s.node.rotation.x = s.baseEuler.x + s.angleX;
      s.node.rotation.z = s.baseEuler.z + s.angleZ;
    }
  }

  private disposeCustomTreeGroup(): void {
    const group = this.customTreeDecoGroup;
    if (!group) return;
    this.customLightMats = [];
    this.customLightHalos = [];
    this.customStarHalos = [];
    const protectedMats = new Set<THREE.Material>([
      ...this.treePotMats,
      ...this.treeBaubleMatsA,
      ...this.treeBaubleMatsB,
      ...this.treeBaubleMatsC,
    ]);
    const templateGeos = new Set<THREE.BufferGeometry>();
    for (const tmpl of [this.treeTemplateBow, this.treeTemplateBells, this.treeTemplateStar]) {
      tmpl?.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.geometry) templateGeos.add(m.geometry);
      });
    }
    const templateMats = new Set<THREE.Material>();
    for (const tmpl of [this.treeTemplateBow, this.treeTemplateBells, this.treeTemplateStar]) {
      tmpl?.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.material) {
          for (const mat of Array.isArray(m.material) ? m.material : [m.material]) templateMats.add(mat);
        }
      });
    }
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.geometry && !templateGeos.has(mesh.geometry)) {
        mesh.geometry.dispose();
      }
      if (mesh.material) {
        for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          if (!protectedMats.has(mat) && !templateMats.has(mat)) mat.dispose();
        }
      }
    });
    group.clear();
  }

  private disposeTreeVfxGroup(): void {
    const group = this.treeVfxGroup;
    if (!group) return;
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.geometry && !geos.has(m.geometry)) {
        geos.add(m.geometry);
        m.geometry.dispose();
      }
      if (m.material) {
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          if (!mats.has(mat)) {
            mats.add(mat);
            mat.dispose();
          }
        }
      }
    });
    group.clear();
    this.treeVfxParticles = [];
  }

  private rebuildTreeVfx(mode: TreeVfxId): void {
    if (this.treeVfxMode === mode || !this.treeVfxGroup) return;
    this.treeVfxMode = mode;
    this.disposeTreeVfxGroup();
    if (mode === 'none') return;

    const count = mode === 'fireflies' ? 16 : 24;
    let sharedGeo: THREE.BufferGeometry;
    if (mode === 'confetti') {
      sharedGeo = new THREE.BoxGeometry(0.024, 0.024, 0.004);
    } else if (mode === 'sparkles' || mode === 'aurora') {
      sharedGeo = new THREE.OctahedronGeometry(0.017, 0);
    } else if (mode === 'fireflies') {
      sharedGeo = new THREE.SphereGeometry(0.016, 8, 6);
    } else {
      sharedGeo = new THREE.IcosahedronGeometry(0.015, 0);
    }

    const paletteByMode: Record<Exclude<TreeVfxId, 'none'>, readonly string[]> = {
      snow: ['#ffffff', '#eaf4ff', '#d8ecff'],
      sparkles: ['#ffe58f', '#fff7d6', '#f7b2d9'],
      fireflies: ['#ffd166', '#ffb703', '#ffe89e'],
      aurora: ['#7dd3fc', '#a7f3d0', '#c4b5fd'],
      confetti: ['#f472b6', '#facc15', '#34d399', '#60a5fa'],
    };
    const colors = paletteByMode[mode];
    const sharedMats = colors.map((hex) =>
      new THREE.MeshStandardMaterial({
        color: hex,
        emissive: new THREE.Color(hex),
        emissiveIntensity: mode === 'snow' ? 0.25 : mode === 'confetti' ? 0.3 : 1.15,
        roughness: 0.35,
      }),
    );

    for (let i = 0; i < count; i += 1) {
      const mat = sharedMats[i % sharedMats.length];
      const mesh = new THREE.Mesh(sharedGeo, mat);
      const frac = i / count;
      const y = mode === 'snow' || mode === 'confetti'
        ? 0.08 + frac * 1.24
        : 0.20 + frac * 1.04;
      const angle = i * 2.39996;
      const radius = 0.20 + ((i * 37) % 100) / 100 * 0.28;
      mesh.position.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
      this.treeVfxGroup.add(mesh);
      this.treeVfxParticles.push({
        mesh,
        phase: i * 0.83,
        speed: mode === 'snow' ? 0.22 + (i % 4) * 0.05 : mode === 'confetti' ? 0.34 + (i % 4) * 0.06 : 0.16 + (i % 5) * 0.04,
        radius,
        angle,
        y,
        sway: 0.03 + (i % 3) * 0.015,
        spinX: (i % 2 === 0 ? 1 : -1) * (1.5 + (i % 3) * 0.6),
        spinY: (i % 3 === 0 ? 1 : -1) * (1.8 + (i % 4) * 0.5),
      });
    }
  }

  private stepTreeVfx(dt: number): void {
    if (this.treeVfxParticles.length === 0 || this.treeVfxMode === 'none') return;
    const t = this.treeVfxClock;
    for (const p of this.treeVfxParticles) {
      if (this.treeVfxMode === 'snow' || this.treeVfxMode === 'confetti') {
        p.y -= p.speed * dt;
        if (p.y < 0.04) p.y = 1.32;
        const wobbleAngle = p.angle + Math.sin(t * 1.3 + p.phase) * 0.32;
        const r = p.radius + Math.cos(t * 1.1 + p.phase) * p.sway;
        p.mesh.position.set(Math.sin(wobbleAngle) * r, p.y, Math.cos(wobbleAngle) * r);
        if (this.treeVfxMode === 'confetti') {
          p.mesh.rotation.x += p.spinX * dt;
          p.mesh.rotation.y += p.spinY * dt;
        }
      } else if (this.treeVfxMode === 'fireflies') {
        const ang = p.angle + t * p.speed * 2.2;
        const bobY = p.y + Math.sin(t * 2.1 + p.phase) * 0.07;
        const r = p.radius + Math.sin(t * 1.4 + p.phase) * 0.05;
        p.mesh.position.set(Math.sin(ang) * r, bobY, Math.cos(ang) * r);
        const s = 0.65 + 0.5 * Math.sin(t * 4.0 + p.phase);
        p.mesh.scale.setScalar(Math.max(0.25, s));
      } else {
        // 'sparkles' or 'aurora'
        p.y += p.speed * dt;
        if (p.y > 1.32) p.y = 0.14;
        const ang = p.angle + (this.treeVfxMode === 'aurora' ? t * 0.65 : t * 0.25);
        const taper = Math.max(0.32, 1.08 - (p.y - 0.14) * 0.62);
        const r = p.radius * taper;
        p.mesh.position.set(Math.sin(ang) * r, p.y, Math.cos(ang) * r);
        p.mesh.rotation.y += p.spinY * dt;
        const pulse = 0.45 + 0.65 * Math.abs(Math.sin(t * 3.2 + p.phase));
        p.mesh.scale.setScalar(pulse);
      }
    }
  }

  private placeOrnamentAtSurface(orn: CustomTreeOrnament): { pos: THREE.Vector3; rad: number } {
    const h = Math.max(0.05, Math.min(0.98, orn.height));
    const rad = (orn.angleDeg * Math.PI) / 180;
    const y = 0.24 + h * 0.82;
    const sinA = Math.sin(rad);
    const cosA = Math.cos(rad);
    if (this.treeFoliage && this.treeRoot) {
      this.treeRoot.updateWorldMatrix(true, true);
      const localOrigin = new THREE.Vector3(sinA * 1.15, y, cosA * 1.15);
      const localTarget = new THREE.Vector3(0, y, 0);
      const worldOrigin = this.treeRoot.localToWorld(localOrigin);
      const worldTarget = this.treeRoot.localToWorld(localTarget);
      const worldDir = worldTarget.sub(worldOrigin).normalize();
      const raycaster = new THREE.Raycaster(worldOrigin, worldDir, 0.05, 1.5);
      const hits = raycaster.intersectObject(this.treeFoliage, true);
      if (hits.length > 0) {
        const hitLocal = this.treeRoot.worldToLocal(hits[0].point.clone());
        hitLocal.x += sinA * 0.018;
        hitLocal.z += cosA * 0.018;
        return { pos: hitLocal, rad };
      }
    }
    const r = Math.max(0.055, 0.34 * (1 - h * 0.72) + 0.03);
    return { pos: new THREE.Vector3(sinA * r, y, cosA * r), rad };
  }

  private buildCustomOrnamentObject(orn: CustomTreeOrnament): THREE.Object3D {
    const scale = Math.max(0.4, Math.min(2.2, orn.scale ?? 1));
    const { pos, rad } = this.placeOrnamentAtSurface(orn);
    if ((orn.kind === 'bow' && this.treeTemplateBow) || (orn.kind === 'bells' && this.treeTemplateBells)) {
      const template = orn.kind === 'bow' ? this.treeTemplateBow! : this.treeTemplateBells!;
      const clone = template.clone(true);
      clone.visible = true;
      clone.position.copy(pos);
      clone.rotation.set(-0.14, rad, 0);
      clone.scale.setScalar(0.74 * scale);
      return clone;
    }

    const holder = new THREE.Group();
    holder.position.copy(pos);
    holder.rotation.set(0, rad, 0);
    holder.scale.setScalar(scale);

    const palette = TREE_PALETTE_PRESETS.pastel.colors;
    const defaultColor =
      orn.kind === 'mikan' ? '#f97316'
      : orn.kind === 'light' ? '#ffe8b8'
      : orn.kind === 'star' ? '#ffd75e'
      : palette[0];
    const hex = orn.color || defaultColor;

    if (orn.kind === 'light') {
      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: new THREE.Color(hex),
        emissiveIntensity: this.treeLightsOn ? 1.5 : 0,
        roughness: 0.25,
      });
      this.customLightMats.push(mat);
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.022, 12, 10),
        mat,
      );
      holder.add(bulb);
      if (this.treeGlowTexture) {
        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.treeGlowTexture,
            color: hex,
            transparent: true,
            opacity: 0.8,
            depthWrite: false,
            blending: THREE.NormalBlending,
          }),
        );
        halo.name = 'Fairy_Glow_Halo';
        halo.scale.setScalar(0.095);
        halo.visible = this.treeLightsOn;
        this.customLightHalos.push(halo);
        holder.add(halo);
      }
      return holder;
    }

    if (orn.kind === 'star') {
      if (this.treeTemplateStar) {
        const clone = this.treeTemplateStar.clone(true);
        clone.visible = true;
        clone.position.copy(pos);
        clone.rotation.set(-0.1, rad, 0);
        clone.scale.setScalar(0.45 * scale);
        if (this.treeGlowTexture) {
          const halo = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: this.treeGlowTexture,
              color: 0xffe48a,
              transparent: true,
              opacity: 0.85,
              depthWrite: false,
              blending: THREE.NormalBlending,
            }),
          );
          halo.name = 'Star_Glow_Halo';
          halo.position.set(0, 0.11, 0.03);
          halo.scale.setScalar(0.42);
          halo.visible = this.treeLightsOn;
          this.customStarHalos.push(halo);
          clone.add(halo);
        }
        return clone;
      }
      const star = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.038, 0),
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: new THREE.Color(hex),
          emissiveIntensity: this.treeLightsOn ? 0.7 : 0,
          roughness: 0.28,
          metalness: 0.25,
        }),
      );
      star.scale.set(1, 1.25, 0.45);
      holder.add(star);
      return holder;
    }

    if (orn.kind === 'mikan') {
      const fruit = new THREE.Mesh(
        new THREE.SphereGeometry(0.036, 14, 12),
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.35 }),
      );
      fruit.scale.set(1.06, 0.86, 1.06);
      const leaf = new THREE.Mesh(
        new THREE.BoxGeometry(0.022, 0.008, 0.012),
        new THREE.MeshStandardMaterial({ color: '#4d9a4c', roughness: 0.6 }),
      );
      leaf.position.set(0.008, 0.032, 0);
      leaf.rotation.z = 0.35;
      holder.add(fruit, leaf);
      return holder;
    }

    // Default / bauble (and fallback if a template mesh is missing)
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.037, 14, 12),
      new THREE.MeshStandardMaterial({ color: hex, roughness: 0.28, metalness: 0.18 }),
    );
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.012, 0.012, 10),
      new THREE.MeshStandardMaterial({ color: '#f2c14e', roughness: 0.3, metalness: 0.5 }),
    );
    cap.position.set(0, 0.037, 0);
    holder.add(sphere, cap);
    return holder;
  }

  /** Updates holiday tree lights, VFX particles, and DIY pot/topper/ornament layers. */
  public setTreeDecor(config?: TreeDecorConfig): void {
    if (!this.isHolidayTree) return;
    const cfg = { ...DEFAULT_TREE_DECOR_CONFIG, ...(config ?? {}) };
    this.treeLightsOn = cfg.lightsOn !== false;

    for (const g of this.treeFairyGlows) {
      if (this.treeLightsOn) {
        g.material.color.copy(g.baseColor);
        g.material.emissive.copy(g.baseEmissive);
        g.material.emissiveIntensity = g.baseIntensity;
      } else {
        g.material.color.set('#b8b5aa');
        g.material.emissiveIntensity = 0;
      }
    }
    for (const h of this.treeFairyHalos) {
      h.sprite.visible = this.treeLightsOn;
    }
    for (const g of this.treeStarGlows) {
      if (this.treeLightsOn) {
        g.material.emissive.set('#ffbf3c');
        g.material.emissiveIntensity = Math.max(0.46, g.baseIntensity);
      } else {
        g.material.emissive.copy(g.baseEmissive);
        g.material.emissiveIntensity = 0;
      }
    }
    const topperIsStar = !this.hasTreeDecor || (cfg.topper ?? 'star') === 'star';
    if (this.treeStarHalo) {
      this.treeStarHalo.visible = this.treeLightsOn && topperIsStar;
    }
    if (this.treeStarLight) {
      this.treeStarLight.intensity = this.treeLightsOn && topperIsStar ? 1.35 : 0;
    }
    if (this.treeWarmLight) {
      this.treeWarmLight.intensity =
        this.treeLightsOn && (!this.hasTreeDecor || cfg.lights !== false) ? 0.42 : 0;
    }

    this.rebuildTreeVfx(cfg.vfx ?? 'none');

    if (!this.hasTreeDecor) return;

    const pot = cfg.pot ?? 'ceramic';
    if (this.treePotCeramic) this.treePotCeramic.visible = pot === 'ceramic';
    if (this.treePotWood) this.treePotWood.visible = pot === 'wood';

    const potColor = cfg.potColor || DEFAULT_TREE_DECOR_CONFIG.potColor!;
    for (const mat of this.treePotMats) {
      mat.color.set(potColor);
    }

    const topper = cfg.topper ?? 'star';
    if (this.treeStarTop) this.treeStarTop.visible = topper === 'star';
    if (this.treeTopBow) this.treeTopBow.visible = topper === 'bow';

    if (this.treeDecoGroups.baubles) this.treeDecoGroups.baubles.visible = cfg.baubles !== false;
    if (this.treeDecoGroups.lights) this.treeDecoGroups.lights.visible = cfg.lights !== false;
    if (this.treeDecoGroups.garland) this.treeDecoGroups.garland.visible = cfg.garland !== false;
    if (this.treeDecoGroups.bows) this.treeDecoGroups.bows.visible = cfg.bows !== false;
    if (this.treeDecoGroups.bells) this.treeDecoGroups.bells.visible = cfg.bells !== false;
    if (this.treeDecoGroups.gifts) this.treeDecoGroups.gifts.visible = cfg.gifts !== false;

    const palettePreset = TREE_PALETTE_PRESETS[cfg.palette ?? 'pastel'] ?? TREE_PALETTE_PRESETS.pastel;
    for (const mat of this.treeBaubleMatsA) mat.color.set(palettePreset.colors[0]);
    for (const mat of this.treeBaubleMatsB) mat.color.set(palettePreset.colors[1]);
    for (const mat of this.treeBaubleMatsC) mat.color.set(palettePreset.colors[2]);

    if (this.customTreeDecoGroup) {
      this.disposeCustomTreeGroup();
      const custom = config?.customOrnaments ?? [];
      for (const orn of custom) {
        this.customTreeDecoGroup.add(this.buildCustomOrnamentObject(orn));
      }
    }
    for (const mat of this.customLightMats) {
      mat.emissiveIntensity = this.treeLightsOn ? 1.5 : 0;
    }
    for (const halo of this.customLightHalos) {
      halo.visible = this.treeLightsOn;
    }
    for (const halo of this.customStarHalos) {
      halo.visible = this.treeLightsOn;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.forceReleaseAllPets();
    this.mixer.removeEventListener('finished', this.onMixerFinished);
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.asset.modelRoot);
    this.disposeCustomTreeGroup();
    this.disposeTreeVfxGroup();
    if (this.treeStarHalo) {
      this.treeStarHalo.removeFromParent();
      (this.treeStarHalo.material as THREE.SpriteMaterial).dispose();
      this.treeStarHalo = null;
    }
    for (const h of this.treeFairyHalos) {
      h.sprite.removeFromParent();
      (h.sprite.material as THREE.SpriteMaterial).dispose();
    }
    this.treeFairyHalos = [];
    if (this.treeStarLight) {
      this.treeStarLight.removeFromParent();
      this.treeStarLight.dispose?.();
      this.treeStarLight = null;
    }
    if (this.treeWarmLight) {
      this.treeWarmLight.removeFromParent();
      this.treeWarmLight.dispose?.();
      this.treeWarmLight = null;
    }
    this.treeGlowTexture?.dispose();
    this.treeGlowTexture = null;
    for (const mat of [
      ...this.treePotMats,
      ...this.treeBaubleMatsA,
      ...this.treeBaubleMatsB,
      ...this.treeBaubleMatsC,
      ...this.treeFairyGlows.map((g) => g.material),
      ...this.treeStarGlows.map((g) => g.material),
    ]) {
      mat.dispose();
    }
    this.boxWallTexture?.dispose();
    this.boxLabelTexture?.dispose();
    disposeWorkshopAsset(this.asset);
  }
}
