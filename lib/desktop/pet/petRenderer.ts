import { createWearableAttachments } from './petWearables';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applyBlink, expressionClip, faceForClip, type FaceName } from './expressions';
import { getCreatorPet, getPetKind, type PetKind } from './petKinds';
import { createCastInteractionMotions } from './castInteractionMotions';
import { creatorAnimationAliases, fitCreatorPetModel } from './creatorPetModel';
import { CLIP_PLAYBACK_RATE, type PetBrainOutput, type PetClipName, type PetYawMode } from './petBrain';
import { hasDevRoomBed, type PetWearStyles } from './settings';
import { createRoomBedMotions, isRoomBedInstance, roomBedMotionName, withGugugagaSleepBreathing } from './roomBedMotion';
import { BED_SPECS, bedView } from './beds';

/**
 * The camera frames a 240 x 240 px base view: feet at (120, 208), 240 px = the vertical fov.
 * Wide poses (social_play_roll, flop, eat, sniff...) reach up to ~197 px beside the feet, ~217 px above
 * and ~76 px below (measureCanvasFit.mjs), so the canvas extends that base view on every side with
 * setViewOffset. Pixels per metre are unchanged, so she draws at the same size; only the edges stop cropping.
 */
export const PET_CANVAS_BASE = 240;
export const PET_CANVAS_PAD = Object.freeze({ x: 104, top: 144, bottom: 56 });
export const PET_CANVAS_W = PET_CANVAS_BASE + PET_CANVAS_PAD.x * 2;
export const PET_CANVAS_H = PET_CANVAS_BASE + PET_CANVAS_PAD.top + PET_CANVAS_PAD.bottom;
/** Canvas px (scale 1) from the stage's top-left to the point the brain's (x, y) is drawn at. */
export const PET_CANVAS_ANCHOR = Object.freeze({ x: PET_CANVAS_W / 2, y: 224 + PET_CANVAS_PAD.top });

/** The pet camera: frames the ~1.07 m cat from feet (y=0) up to ears in the 240 px base view, extended by PET_CANVAS_PAD. */
export function createPetCamera(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
  camera.position.set(0, 0.62, 3.05);
  camera.lookAt(0, 0.56, 0);
  camera.setViewOffset(PET_CANVAS_BASE, PET_CANVAS_BASE, -PET_CANVAS_PAD.x, -PET_CANVAS_PAD.top, PET_CANVAS_W, PET_CANVAS_H);
  camera.updateMatrixWorld(true);
  return camera;
}

const CROSSFADE_BY_CLIP: Record<PetClipName, number> = {
  idle: 0.25,
  walk: 0.20,
  trot: 0.18,
  run: 0.18,
  run_stop: 0.12,
  pet_head: 0.20,
  pet_chin: 0.20,
  pet_back: 0.20,
  held: 0.18,
  crouch_wiggle: 0.20,
  eat: 0.20,
  flop: 0.25,
  happy_hop: 0.15,
  boop: 0.15,
  land: 0.15,
  pounce: 0.15,
  swat: 0.15,
  stretch: 0.20,
  lie_down: 0.18,
  sleep: 0.18,
  wake_up: 0.18,
  sit_down: 0.16,
  groom: 0.16,
  scratch_ear: 0.16,
  look_around: 0.16,
  stand_up: 0.16,
  jump_up: 0.12,
  land_ledge: 0.12,
  peek_down: 0.18,
  hop_down: 0.12,
  social_nose_touch: 0.16,
  social_sniff: 0.16,
  social_cheek_rub: 0.16,
  social_receive: 0.16,
  social_groom_other: 0.16,
  social_startle_jump: 0.12,
  social_play_roll: 0.16,
};

const ACTIVE_INTERVAL_MS = 1000 / 30;
const IDLE_INTERVAL_MS = 1000 / 10;

export interface PetRendererMetrics {
  drawCount: number;
  geometries: number;
  textures: number;
  canvasWidth: number;
  canvasHeight: number;
  loaded: boolean;
  webglAvailable: boolean;
}

export interface PetRendererHandle {
  renderFrame(
    nowMs: number,
    output: PetBrainOutput,
    dtSeconds: number,
    documentHidden: boolean,
  ): boolean;
  /** Normalized screen position of the animated bite point, when drawn. */
  getBitePoint?(): Readonly<{ x: number; y: number }> | null;
  resize(dpr?: number): void;
  /** Scales all light intensities (1 = default). */
  setBrightness(multiplier: number): void;
  setWearables(ids: readonly string[], wearStyles?: PetWearStyles): Promise<void>;
  getMetrics(): PetRendererMetrics;
  dispose(): void;
}

function targetYawRadians(facing: -1 | 1, yawMode: PetYawMode): number {
  if (yawMode === 'profile') {
    return facing * (Math.PI / 2);
  }
  if (yawMode === 'held') {
    return facing * ((15 * Math.PI) / 180);
  }
  return facing * ((25 * Math.PI) / 180);
}

function createShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(20, 16, 28, 0.34)');
  grad.addColorStop(0.65, 'rgba(20, 16, 28, 0.14)');
  grad.addColorStop(1, 'rgba(20, 16, 28, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function disposeObjectTree(root: THREE.Object3D): void {
  const seenTextures = new Set<THREE.Texture>();
  const seenMaterials = new Set<THREE.Material>();
  const seenGeometries = new Set<THREE.BufferGeometry>();
  const seenSkeletons = new Set<THREE.Skeleton>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    const skeleton = (obj as THREE.SkinnedMesh).skeleton;
    if (skeleton && !seenSkeletons.has(skeleton)) {
      seenSkeletons.add(skeleton);
      skeleton.dispose();
    }
    if (mesh.geometry && !seenGeometries.has(mesh.geometry)) {
      seenGeometries.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const matOrList = mesh.material;
    if (!matOrList) return;
    const mats = Array.isArray(matOrList) ? matOrList : [matOrList];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (!mat || seenMaterials.has(mat)) continue;
      seenMaterials.add(mat);
      for (const val of Object.values(mat)) {
        if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
          const tex = val as THREE.Texture;
          if (!seenTextures.has(tex)) {
            seenTextures.add(tex);
            tex.dispose();
          }
        }
      }
      mat.dispose();
    }
  });
}

/**
 * Creates the three.js renderer for the selected pet on a small transparent canvas.
 * Falls back to a no-op handle if WebGL is unavailable (e.g., jsdom tests).
 */
export function createPetRenderer(
  canvas: HTMLCanvasElement,
  kind: PetKind = 'little-vivi',
  petId?: string,
): PetRendererHandle {
  const pet = getPetKind(kind);
  const creator = getCreatorPet(kind);
  canvas.dataset.modelLoadState = 'loading';
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    });
  } catch {
    renderer = null;
  }

  if (!renderer) {
    canvas.dataset.modelLoadState = 'failed';
    return {
      renderFrame: () => false,
      resize: () => {},
      setBrightness: () => {},
      setWearables: async () => {},
      getMetrics: () => ({
        drawCount: 0,
        geometries: 0,
        textures: 0,
        canvasWidth: PET_CANVAS_W,
        canvasHeight: PET_CANVAS_H,
        loaded: false,
        webglAvailable: false,
      }),
      dispose: () => {},
    };
  }

  const gl = renderer;
  const applySize = (dprRaw?: number) => {
    const dpr = Math.min(dprRaw ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1), 1.5);
    gl.setPixelRatio(dpr);
    gl.setSize(PET_CANVAS_W, PET_CANVAS_H, false);
  };
  applySize();
  gl.setClearColor(0x000000, 0);
  gl.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = createPetCamera();
  // Align Gugugaga’s rest pose to the furniture snapshot’s projection. Blend into
  // the bed camera as the body rolls so standing/waking still matches the rig view.
  const isGugugaga = kind === 'creator-lifequest-gugugaga';
  const ashCamera = isGugugaga && hasDevRoomBed ? createPetCamera() : null;
  const ashView = ashCamera ? bedView(BED_SPECS['unity-room-bed']) : null;
  function cameraForAsh(amount: number): THREE.PerspectiveCamera {
    if (!ashCamera || !ashView || amount <= 0) return camera;
    const a = amount * amount * (3 - 2 * amount);
    const d0 = Math.hypot(3.05, .06);
    const d = THREE.MathUtils.lerp(d0, ashView.distanceM, a);
    const pitch = THREE.MathUtils.lerp(Math.atan2(.06, 3.05), ashView.pitch, a);
    const target = .56 * (1 - a);
    ashCamera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(3.05 * Math.tan(THREE.MathUtils.degToRad(14)) / d));
    ashCamera.position.set(0, target + d * Math.sin(pitch), d * Math.cos(pitch));
    ashCamera.lookAt(0, target, 0);
    const shiftY = PET_CANVAS_ANCHOR.y - 16 - (PET_CANVAS_PAD.top + PET_CANVAS_BASE / 2);
    ashCamera.setViewOffset(PET_CANVAS_BASE, PET_CANVAS_BASE, -PET_CANVAS_PAD.x, -PET_CANVAS_PAD.top - shiftY * a, PET_CANVAS_W, PET_CANVAS_H);
    ashCamera.updateMatrixWorld(true);
    return ashCamera;
  }

  // Brighter than physical defaults so her white fur reads white, not grey
  // (a rough PBR material with no environment map loses a lot of light).
  const LIGHT_BASE = { hemi: 2.6, key: 1.9, fill: 0.9, rim: 0.35 };
  const hemi = new THREE.HemisphereLight(0xffffff, 0xece6f2, LIGHT_BASE.hemi);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfffaf2, LIGHT_BASE.key);
  keyLight.position.set(1.8, 3.2, 2.6);
  scene.add(keyLight);

  // Front fill so the face never sits in shade.
  const fillLight = new THREE.DirectionalLight(0xffffff, LIGHT_BASE.fill);
  fillLight.position.set(-0.6, 0.9, 3.0);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xf28bc0, LIGHT_BASE.rim);
  rimLight.position.set(-2.0, 1.6, -1.8);
  scene.add(rimLight);

  // Contact shadow blob beneath feet
  const shadowGeo = new THREE.PlaneGeometry(0.68, 0.44);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowTex = createShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial(
    shadowTex
      ? {
          map: shadowTex,
          color: 0xffffff,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        }
      : {
          color: 0x181420,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
        },
  );
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.set(0, 0.005, 0);
  scene.add(shadowMesh);

  const modelPivot = new THREE.Group();
  scene.add(modelPivot);

  let disposed = false;
  let loaded = false;
  let mixer: THREE.AnimationMixer | null = null;
  let headBone: THREE.Object3D | null = null;
  const HEAD_UP = new THREE.Vector3(0, 1, 0);
  // The two built-ins paint the mouth on their face, rather than using a jaw bone.
  const biteOffset = !creator
    ? new THREE.Vector3(0, kind === 'doro' ? .044 : .022, kind === 'doro' ? .345 : .235)
    : null;
  let biteBone: THREE.Object3D | null = null;
  let authoredBiteOffset: THREE.Vector3 | null = null;
  const biteProjection = new THREE.Vector3();
  const bitePoint = { x: 0, y: 0 };
  let biteProjected = false;
  const savedHeadQuat = new THREE.Quaternion();
  const glanceQuat = new THREE.Quaternion();
  const actions = new Map<string, THREE.AnimationAction>();

  let currentClip: PetClipName | null = null;
  let activeAction: THREE.AnimationAction | null = null;
  let authoredFaceClip: string | null = null;
  let currentYaw = targetYawRadians(1, 'three_quarter');
  let drawCount = 0;
  let lastRenderMs = -Infinity;
  let pendingMixerDt = 0;
  let lastX = NaN;
  let lastY = NaN;
  let dirty = true;
  let petRoot: THREE.Object3D | null = null;
  const wearables = createWearableAttachments(kind, () => petRoot, () => { dirty = true; }, petId);

  // Facial expressions: swap the face material's base-colour map (face is painted into it).
  let faceMaterial: THREE.MeshStandardMaterial | null = null;
  const faceMaps = new Map<FaceName, THREE.Texture>();
  let appliedFace: FaceName = 'face_open';
  const morphs: Array<{ weights: number[]; index: number }> = [];
  const faceMorph = creator?.faceMorph;
  const currentFaceClip = () => expressionClip(currentClip ?? 'idle', authoredFaceClip, kind);
  let nextBlinkAtSec = NaN;

  function desiredFace(nowMs: number): FaceName {
    if (!activeAction || !currentClip) return 'face_open';
    const base = faceForClip(currentFaceClip(), activeAction.time, kind);
    return applyBlink(base, nowMs / 1000, nextBlinkAtSec, Math.random, kind).face;
  }

  function updateFace(nowMs: number): void {
    if ((!faceMaterial && !morphs.length) || !activeAction || !currentClip) return;
    const base = faceForClip(currentFaceClip(), activeAction.time, kind);
    const r = applyBlink(base, nowMs / 1000, nextBlinkAtSec, Math.random, kind);
    nextBlinkAtSec = r.nextBlinkAtSec;
    if (faceMorph) {
      const weight = faceMorph.weights[r.face] ?? 0;
      for (const { weights, index } of morphs) weights[index] = weight;
    }
    if (r.face === appliedFace) return;
    if (faceMaterial) {
      const map = faceMaps.get(r.face) ?? faceMaps.get('face_open');
      if (!map) return;
      if (map !== faceMaterial.map) {
        faceMaterial.map = map;
        faceMaterial.needsUpdate = true;
      }
      if (Object.hasOwn(pet.expressions.textures, r.face) && r.face !== 'face_open' && !faceMaps.has(r.face)) return;
    }
    appliedFace = r.face;
    // Report only the face actually applied, not the pending texture request.
    canvas.dataset.petFace = appliedFace;
  }

  function loadFaces(original: THREE.Texture): void {
    faceMaps.set('face_open', original);
    const texLoader = new THREE.TextureLoader();
    const textures: Record<FaceName, string> = pet.expressions.textures;
    Object.keys(textures).forEach((name) => {
      if (name === 'face_open') return;
      texLoader.load(pet.expressionsBaseUrl + textures[name], (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        // Match the glTF texture conventions or the face lands upside down / washed out.
        tex.flipY = original.flipY;
        tex.colorSpace = original.colorSpace;
        tex.wrapS = original.wrapS;
        tex.wrapT = original.wrapT;
        tex.channel = original.channel;
        tex.repeat.copy(original.repeat);
        tex.offset.copy(original.offset);
        tex.center.copy(original.center);
        tex.rotation = original.rotation;
        tex.matrixAutoUpdate = original.matrixAutoUpdate;
        tex.matrix.copy(original.matrix);
        tex.needsUpdate = true;
        faceMaps.set(name, tex);
        dirty = true;
      });
    });
  }

  let lastSocialClipToken: string | undefined;
  function playClip(clip: PetClipName, loop: boolean, forceRestart = false, roomBed = false, seated = false): void {
    if (!mixer || actions.size === 0) return;
    const fallback: PetClipName = clip === 'trot' || clip === 'run' ? 'walk' : 'idle';
    const specialName = roomBedMotionName(clip);
    const resolvedName = seated && clip === 'idle' && actions.has('cast_seated_idle') ? 'cast_seated_idle' : roomBed && actions.has(specialName) ? specialName : actions.has(clip) ? clip : fallback;
    const nextAction = actions.get(resolvedName);
    if (!nextAction) return;

    if (currentClip === clip && activeAction === nextAction && !forceRestart) {
      return;
    }

    const fade = CROSSFADE_BY_CLIP[clip] ?? 0.2;
    nextAction.reset();
    // Only the authored clip gets the locomotion rate (a walk standing in for trot/run stays 1x).
    nextAction.timeScale = !creator && resolvedName === clip ? CLIP_PLAYBACK_RATE[clip] ?? 1 : 1;
    if (loop) {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
      nextAction.clampWhenFinished = false;
    } else {
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = true;
    }
    nextAction.play();

    if (activeAction && activeAction !== nextAction) {
      activeAction.crossFadeTo(nextAction, fade, true);
    }

    activeAction = nextAction;
    currentClip = clip;
    authoredFaceClip = creator ? nextAction.getClip().name : null;
    canvas.dataset.petPlayingClip = nextAction.getClip().name;
    dirty = true;
    if (resolvedName === specialName) canvas.dataset.roomBedMotion = resolvedName;
    else delete canvas.dataset.roomBedMotion;
  }

  const loader = new GLTFLoader();
  loader.load(
    pet.glbUrl,
    (gltf) => {
      if (disposed) {
        disposeObjectTree(gltf.scene);
        return;
      }
      const root = gltf.scene;
      const fitted = creator ? fitCreatorPetModel(root, creator.desktopFit) : null;
      const supportsRoomBed = hasDevRoomBed && (kind === 'creator-lifequest-jingjing' || kind === 'creator-lifequest-gugugaga');
      const roomMotions = supportsRoomBed && fitted ? createRoomBedMotions(fitted, gltf.animations, kind) : null;
      modelPivot.add(roomMotions?.stage ?? fitted ?? root);
      petRoot = root;
      void wearables.refresh();

      let mouthMesh: THREE.Mesh | null = null;
      root.traverse((node) => {
        const landmark = node.name.split(/[:|]/).at(-1) ?? '';
        if (creator && /^(?:mouth[_ .-]?(?:socket|anchor)|(?:socket|anchor)[_ .-]?mouth)$/i.test(landmark)) biteBone = node;
        if (creator && /^mouth$/i.test(landmark) && (node as THREE.Mesh).isMesh) mouthMesh = node as THREE.Mesh;
        if (!headBone && node.name === 'head') {
          headBone = node;
        }
        const mesh = node as THREE.Mesh;
        if (mesh.isMesh && faceMorph && mesh.morphTargetInfluences) {
          const index = mesh.morphTargetDictionary?.[faceMorph.name];
          if (index !== undefined) morphs.push({ weights: mesh.morphTargetInfluences, index });
        }
        if (!faceMaterial && mesh.isMesh) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            const std = m as THREE.MeshStandardMaterial;
            if (std && std.name === pet.faceMaterialName && std.map) {
              faceMaterial = std;
              loadFaces(std.map);
              break;
            }
          }
        }
      });
      if (creator && !biteBone && headBone && mouthMesh) {
        const mouth = mouthMesh as THREE.Mesh;
        mouth.geometry.computeBoundingBox();
        if (mouth.geometry.boundingBox) {
          authoredBiteOffset = headBone.worldToLocal(mouth.localToWorld(mouth.geometry.boundingBox.getCenter(new THREE.Vector3())));
        }
      }

      mixer = new THREE.AnimationMixer(roomMotions?.stage ?? root);

      for (let i = 0; i < gltf.animations.length; i++) {
        const source = gltf.animations[i];
        const clip = isGugugaga && source.name === 'sleep' ? withGugugagaSleepBreathing(source, root) : source;
        actions.set(clip.name, mixer.clipAction(clip));
      }

      for (const clip of roomMotions?.clips ?? []) actions.set(clip.name, mixer.clipAction(clip));
      if (creator) {
        for (const [destination, name] of creatorAnimationAliases(creator.actions, gltf.animations)) {
          const action = actions.get(name);
          if (action) actions.set(destination, action);
        }
      }
      // Native character clips take precedence; replace generic action aliases with rig-specific acting.
      for (const clip of createCastInteractionMotions(root, kind, new Set(gltf.animations.map(a => a.name)), gltf.animations)) {
        actions.set(clip.name, mixer.clipAction(clip));
      }
      loaded = true;
      dirty = true;
      playClip(currentClip ?? 'idle', true, true);
    },
    undefined,
    (err) => {
      if (!disposed) {
        canvas.dataset.modelLoadState = 'failed';
        console.warn(`[petRenderer] Failed to load ${pet.glbUrl}:`, err);
      }
    },
  );

  return {
    resize: applySize,
    setWearables: wearables.set,

    setBrightness(multiplier) {
      const m = Number.isFinite(multiplier) ? Math.min(2, Math.max(0.3, multiplier)) : 1;
      hemi.intensity = LIGHT_BASE.hemi * m;
      keyLight.intensity = LIGHT_BASE.key * m;
      fillLight.intensity = LIGHT_BASE.fill * m;
      rimLight.intensity = LIGHT_BASE.rim * m;
      dirty = true;
    },

    renderFrame(nowMs, output, dtSeconds, documentHidden) {
      if (disposed || output.hidden || documentHidden) {
        return false;
      }

      pendingMixerDt += Math.min(Math.max(0, dtSeconds), 0.1);

      const roomBed = isRoomBedInstance(output.bedId) && actions.has(roomBedMotionName(output.clip));
      const parentYaw = roomBed && Number.isFinite(output.supportYawDeg)
        ? THREE.MathUtils.degToRad(output.supportYawDeg ?? 0) : 0;
      const desiredYaw = roomBed ? parentYaw + (isGugugaga ? 0 : .16) : targetYawRadians(output.facing, output.yawMode);
      const yawDelta = THREE.MathUtils.euclideanModulo(desiredYaw - currentYaw + Math.PI, 2 * Math.PI) - Math.PI;
      const yawDiff = Math.abs(yawDelta);
      const moved =
        Number.isNaN(lastX) ||
        Math.abs(output.x - lastX) > 0.25 ||
        Math.abs(output.y - lastY) > 0.25;

      const isActive =
        !output.loop ||
        (output.clip !== 'idle' && output.clip !== 'flop' && output.clip !== 'sleep') ||
        moved ||
        (loaded && (faceMaterial !== null || morphs.length > 0) && desiredFace(nowMs) !== appliedFace) ||
        yawDiff > 0.015 ||
        Math.abs(output.tiltDeg) > 0.2 ||
        Math.abs(output.squash) > 0.01 ||
        wearables.fading(output.clip) ||
        dirty;

      const minInterval = isActive ? ACTIVE_INTERVAL_MS : IDLE_INTERVAL_MS;
      // Allow 1.5 ms rAF jitter tolerance so 60 Hz ticks lock onto 30 fps / 10 fps cleanly.
      if (nowMs - lastRenderMs < minInterval - 1.5) {
        return false;
      }

      const stepDt = Math.min(pendingMixerDt, 0.15);
      pendingMixerDt = 0;
      lastRenderMs = nowMs;
      lastX = output.x;
      lastY = output.y;
      dirty = false;

      if (loaded) {
        playClip(output.clip, output.loop, !!output.socialClipToken && output.socialClipToken !== lastSocialClipToken, roomBed, output.seated);
        lastSocialClipToken = output.socialClipToken;
        if (mixer && output.previewTimeSec !== undefined && activeAction) {
          activeAction.stopFading(); activeAction.setEffectiveWeight(1);
          activeAction.time = Math.max(0, Math.min(activeAction.getClip().duration, output.previewTimeSec));
          mixer.update(0);
        } else if (mixer && stepDt > 0) {
          mixer.update(stepDt);
        }
        updateFace(nowMs);
      }
      // Parasol out of the way while she flops/rolls (fades 120 ms, keeps the active frame rate while fading).
      wearables.update(output.clip, stepDt);

      // Smooth yaw toward facing target
      const yawLerp = 1 - Math.exp(-12 * Math.max(stepDt, 1 / 30));
      currentYaw = output.previewTimeSec !== undefined ? desiredYaw : currentYaw + yawDelta * yawLerp;
      const pitch = roomBed ? THREE.MathUtils.degToRad(output.supportPitchDeg ?? 0) : 0;
      const roll = roomBed ? THREE.MathUtils.degToRad(output.supportRollDeg ?? 0) : 0;
      modelPivot.rotation.set(pitch, currentYaw, roll - THREE.MathUtils.degToRad(output.tiltDeg), 'YXZ');

      // Volume-preserving squash-and-stretch
      const sy = roomBed && isGugugaga ? 1 : Math.min(1.25, Math.max(0.78, 1 + output.squash));
      const sxz = 1 / Math.sqrt(sy);
      modelPivot.scale.set(sxz, sy, sxz);

      // Subtle head glance when watching cursor (quaternion-safe & transient so it never accumulates or gimbal-flips)
      let appliedHeadGlance = false;
      if (headBone && !(roomBed && isGugugaga) && Math.abs(output.lookYawDeg) > 0.1) {
        savedHeadQuat.copy(headBone.quaternion);
        const glanceRad = Math.max(-0.45, Math.min(0.45, ((output.lookYawDeg * Math.PI) / 180) * 0.35));
        glanceQuat.setFromAxisAngle(HEAD_UP, glanceRad);
        headBone.quaternion.multiply(glanceQuat);
        appliedHeadGlance = true;
      }

      // Hide shadow when carried or airborne
      const airborne =
        output.clip === 'held' ||
        output.clip === 'pounce' ||
        output.clip === 'happy_hop' ||
        output.clip === 'jump_up';
      shadowMesh.visible = !airborne && !roomBed;

      let ashBlend = 0;
      if (roomBed && isGugugaga && activeAction) {
        const progress = activeAction.time / activeAction.getClip().duration;
        ashBlend = output.clip === 'sleep' ? 1 : output.clip === 'wake_up' ? 1 - progress : progress;
      }
      const renderCamera = cameraForAsh(THREE.MathUtils.clamp(ashBlend, 0, 1));
      biteProjected = false;
      if (loaded && output.clip === 'eat') {
        const headOffset = authoredBiteOffset ?? biteOffset;
        if (biteBone) biteBone.getWorldPosition(biteProjection);
        else if (headBone && headOffset) headBone.localToWorld(biteProjection.copy(headOffset));
        else modelPivot.localToWorld(biteProjection.set(0, .47, .3));
        biteProjection.project(renderCamera);
        bitePoint.x = (biteProjection.x + 1) / 2;
        bitePoint.y = (1 - biteProjection.y) / 2;
        biteProjected = Number.isFinite(bitePoint.x) && Number.isFinite(bitePoint.y);
      }
      gl.render(scene, renderCamera);
      if (loaded && canvas.dataset.modelLoadState === 'loading') canvas.dataset.modelLoadState = 'ready';
      if (headBone && appliedHeadGlance) {
        headBone.quaternion.copy(savedHeadQuat);
      }
      drawCount += 1;
      return true;
    },

    getBitePoint() { return biteProjected ? bitePoint : null; },

    getMetrics() {
      return {
        drawCount,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        canvasWidth: canvas.width,
        canvasHeight: canvas.height,
        loaded,
        webglAvailable: true,
      };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      wearables.dispose();
      petRoot = null;
      // Swapped-in face maps are not reachable from the scene once the original is restored.
      if (faceMaterial) faceMaterial.map = faceMaps.get('face_open') ?? faceMaterial.map;
      faceMaps.forEach((tex, name) => {
        if (name !== 'face_open') tex.dispose();
      });
      faceMaps.clear();

      if (mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(mixer.getRoot());
        mixer = null;
      }
      actions.clear();
      headBone = null;

      disposeObjectTree(scene);
      scene.clear();
      // StrictMode can set up another renderer on this same canvas after cleanup.
      gl.dispose();
    },
  };
}
