import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import JSZip from 'jszip';
import type {
  PetWorkshopItemManifest,
  WorkshopLoadedAsset,
  WorkshopNodeIndex,
  WorkshopValidationResult,
} from './types';
import { adaptWorkshopMaterials } from './workshopMaterialAdapter';

export const WORKSHOP_SOFT_TRIANGLE_BUDGET = 5000;
export const WORKSHOP_HARD_TRIANGLE_CAP = 15000;
export const WORKSHOP_MAX_TEXTURE_SIZE = 512;
export const WORKSHOP_MAX_ANIMATED_NODES = 12;

function sanitizeId(raw: string): string {
  return raw
    .replace(/\.(glb|petitem|zip)$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'workshop_item';
}

export function synthesizeDefaultManifest(idHint: string): PetWorkshopItemManifest {
  const id = sanitizeId(idHint);
  const displayName = id
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');

  return {
    schemaVersion: '1.0',
    id,
    name: displayName || 'Workshop Toy',
    category: 'toy',
    tags: ['workshop', 'custom'],
    placement: {
      surface: 'taskbar_floor',
      draggable: true,
      throwable: true,
      carryPetsWhenDragged: false,
      defaultScale: 1.0,
    },
    physics: {
      mass: 0.6,
      bounciness: 0.45,
      friction: 0.5,
      squashOnImpact: true,
      wobbleOnPetInteract: true,
      hitSparkles: true,
    },
    animations: {
      onIdle: null,
      onInteractStart: null,
      onInteractLoop: null,
      onInteractEnd: null,
      onImpact: null,
      onMove: null,
      moveReferenceSpeed: 1.2,
    },
    sfx: {
      onImpact: 'builtin:tap',
      onInteractStart: 'builtin:chirp',
      onInteractLoop: null,
    },
    interactions: [
      {
        id: 'play_default',
        label: `Play with ${displayName || 'Toy'}`,
        socket: 'SOCKET_STAND_0',
        lookAtSocket: 'SOCKET_LOOK_AT',
        approachMode: 'walk_to',
        attachToSocket: false,
        petVerb: 'pet_bat',
        itemClip: null,
        vfxSocket: 'SOCKET_VFX_0',
        vfxType: 'sparkles',
        durationRange: [3, 6],
        priorityWeight: 1.0,
        cooldownSeconds: 4,
        moodDelta: { happiness: 10 },
      },
    ],
  };
}

function extractEmbeddedManifest(scene: THREE.Object3D): PetWorkshopItemManifest | null {
  if (scene.userData?.petWorkshop && typeof scene.userData.petWorkshop === 'object') {
    return scene.userData.petWorkshop as PetWorkshopItemManifest;
  }
  let found: PetWorkshopItemManifest | null = null;
  scene.traverse((obj) => {
    if (!found && obj.userData?.petWorkshop && typeof obj.userData.petWorkshop === 'object') {
      found = obj.userData.petWorkshop as PetWorkshopItemManifest;
    }
  });
  return found;
}

function countTrianglesAndTextures(root: THREE.Object3D): {
  triangleCount: number;
  maxTextureSize: number;
} {
  let triangleCount = 0;
  let maxTextureSize = 0;
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.name.startsWith('COLLIDER_')) return;

    const geo = mesh.geometry;
    if (geo && !seenGeos.has(geo)) {
      seenGeos.add(geo);
      if (geo.index) {
        triangleCount += Math.floor(geo.index.count / 3);
      } else {
        const pos = geo.getAttribute('position');
        if (pos) triangleCount += Math.floor(pos.count / 3);
      }
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) {
      if (!mat) continue;
      for (const val of Object.values(mat)) {
        if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
          const tex = val as THREE.Texture;
          if (seenTextures.has(tex)) continue;
          seenTextures.add(tex);
          const img = tex.image as { width?: number; height?: number } | undefined;
          if (img) {
            maxTextureSize = Math.max(maxTextureSize, img.width ?? 0, img.height ?? 0);
          }
        }
      }
    }
  });

  return { triangleCount, maxTextureSize };
}

function countAnimatedNodes(clips: readonly THREE.AnimationClip[]): number {
  const nodes = new Set<string>();
  for (const clip of clips) {
    for (const track of clip.tracks) {
      const dot = track.name.indexOf('.');
      nodes.add(dot >= 0 ? track.name.slice(0, dot) : track.name);
    }
  }
  return nodes.size;
}

function indexSpecialNodes(root: THREE.Object3D): WorkshopNodeIndex {
  const nodes: WorkshopNodeIndex = {
    sockets: new Map(),
    colliders: new Map(),
    wheels: [],
    springs: [],
    glows: [],
    hinges: [],
  };

  root.traverse((obj) => {
    const name = obj.name || '';
    if (!name) return;
    if (name.startsWith('SOCKET_')) {
      nodes.sockets.set(name, obj);
    } else if (name.startsWith('COLLIDER_')) {
      nodes.colliders.set(name, obj);
      obj.visible = false;
    } else if (name.startsWith('WHEEL_')) {
      nodes.wheels.push(obj);
    } else if (name.startsWith('SPRING_')) {
      nodes.springs.push(obj);
    } else if (name.startsWith('GLOW_')) {
      nodes.glows.push(obj);
    } else if (name.startsWith('HINGE_')) {
      nodes.hinges.push(obj);
    }
  });

  return nodes;
}

function parseGlbBuffer(buffer: ArrayBuffer): Promise<GLTF> {
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.parse(buffer, '', resolve, reject);
  });
}

export interface LoadWorkshopOptions {
  idHint?: string;
  siblingManifest?: PetWorkshopItemManifest | null;
  skipMaterialAdapt?: boolean;
  triangleCap?: number;
}

/**
 * Loads and validates a `.glb` ArrayBuffer into a normalized `WorkshopLoadedAsset`
 * with `BOTTOM_CENTER_Y0` pivot, indexed `SOCKET_*` / physics nodes, and adapted materials.
 */
export async function loadWorkshopGlbBuffer(
  buffer: ArrayBuffer,
  options: LoadWorkshopOptions = {},
): Promise<WorkshopLoadedAsset> {
  const gltf = await parseGlbBuffer(buffer);
  const modelRoot = gltf.scene;
  modelRoot.updateMatrixWorld(true);

  const embedded = extractEmbeddedManifest(modelRoot);
  const supplied = embedded ?? options.siblingManifest;
  const defaults = synthesizeDefaultManifest(options.idHint ?? 'workshop_item');
  const manifest: PetWorkshopItemManifest = {
    ...defaults,
    ...supplied,
    placement: { ...defaults.placement, ...supplied?.placement },
    physics: { ...defaults.physics, ...supplied?.physics },
    animations: { ...defaults.animations, ...supplied?.animations },
  };

  // Normalize pivot so bottom-center sits at (0, 0, 0) (Taskbar Floor Y = 0).
  const rawBox = new THREE.Box3().setFromObject(modelRoot);
  let pivotNormalized = false;
  if (!rawBox.isEmpty() && Math.abs(rawBox.min.y) > 0.001) {
    modelRoot.position.y += -rawBox.min.y;
    pivotNormalized = true;
  }

  const root = new THREE.Group();
  root.name = `workshop_${manifest.id}`;
  root.add(modelRoot);
  root.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  if (!bounds.isEmpty()) {
    bounds.getSize(size);
    bounds.getCenter(center);
  }

  const nodes = indexSpecialNodes(root);

  // Backward compatibility: auto-generate fallback sockets if plain .glb has none.
  if (nodes.sockets.size === 0) {
    const radius = Math.max(size.x, size.z) * 0.5 || 0.35;
    const stand = new THREE.Object3D();
    stand.name = 'SOCKET_STAND_0';
    stand.position.set(0, 0, radius + 0.35);
    modelRoot.add(stand);
    nodes.sockets.set('SOCKET_STAND_0', stand);

    const lookAt = new THREE.Object3D();
    lookAt.name = 'SOCKET_LOOK_AT';
    lookAt.position.set(center.x - modelRoot.position.x, center.y - modelRoot.position.y, center.z - modelRoot.position.z);
    modelRoot.add(lookAt);
    nodes.sockets.set('SOCKET_LOOK_AT', lookAt);
    root.updateMatrixWorld(true);
  }

  const clips = new Map<string, THREE.AnimationClip>();
  for (const clip of gltf.animations) {
    if (clip.name) clips.set(clip.name, clip);
  }

  const { triangleCount, maxTextureSize } = countTrianglesAndTextures(root);
  const animatedNodeCount = countAnimatedNodes(gltf.animations);

  const errors: string[] = [];
  const warnings: string[] = [];

  if (manifest.schemaVersion !== '1.0') {
    errors.push(`Unsupported schemaVersion "${String(manifest.schemaVersion)}" (expected "1.0").`);
  }
  const triangleCap = options.triangleCap ?? WORKSHOP_HARD_TRIANGLE_CAP;
  if (triangleCount > triangleCap) {
    errors.push(`Triangle count ${triangleCount} exceeds hard cap (${triangleCap}).`);
  } else if (triangleCount > WORKSHOP_SOFT_TRIANGLE_BUDGET) {
    warnings.push(`Triangle count ${triangleCount} exceeds soft budget (${WORKSHOP_SOFT_TRIANGLE_BUDGET}).`);
  }
  if (maxTextureSize > WORKSHOP_MAX_TEXTURE_SIZE) {
    warnings.push(`Texture size ${maxTextureSize}px exceeds recommended ${WORKSHOP_MAX_TEXTURE_SIZE}px.`);
  }
  if (animatedNodeCount > WORKSHOP_MAX_ANIMATED_NODES) {
    warnings.push(`Animated node count ${animatedNodeCount} exceeds budget (${WORKSHOP_MAX_ANIMATED_NODES}).`);
  }
  if (pivotNormalized) {
    warnings.push(`Model bottom minY was ${rawBox.min.y.toFixed(3)}; shifted to Y=0.`);
  }

  if (!options.skipMaterialAdapt) {
    adaptWorkshopMaterials(root);
  }

  const validation: WorkshopValidationResult = {
    valid: errors.length === 0,
    errors,
    warnings,
    triangleCount,
    maxTextureSize,
    animatedNodeCount,
    pivotNormalized,
  };

  return {
    manifest,
    root,
    modelRoot,
    clips,
    nodes,
    bounds,
    size,
    validation,
  };
}

/**
 * Loads a `.petitem` (standard `.zip`) bundle containing `model.glb`, optional `item.json`,
 * optional `icon.png`, and optional `sfx/*`.
 */
export async function loadPetItemBundle(
  zipBuffer: ArrayBuffer,
  options: Omit<LoadWorkshopOptions, 'siblingManifest'> = {},
): Promise<WorkshopLoadedAsset> {
  const zip = await JSZip.loadAsync(zipBuffer);
  const glbFile = zip.file('model.glb') ?? zip.file(/\.glb$/i)[0];
  if (!glbFile) {
    throw new Error('Invalid .petitem bundle: missing model.glb');
  }

  const itemJsonFile = zip.file('item.json');
  let siblingManifest: PetWorkshopItemManifest | null = null;
  if (itemJsonFile) {
    siblingManifest = JSON.parse(await itemJsonFile.async('text')) as PetWorkshopItemManifest;
  }

  const glbBuffer = await glbFile.async('arraybuffer');
  const asset = await loadWorkshopGlbBuffer(glbBuffer, {
    ...options,
    siblingManifest,
  });

  if (typeof URL !== 'undefined' && typeof Blob !== 'undefined') {
    const iconFile = zip.file('icon.png');
    if (iconFile) {
      const iconBlob = await iconFile.async('blob');
      asset.iconUrl = URL.createObjectURL(iconBlob);
    }
    const sfxFiles = zip.file(/^sfx\/.+\.(ogg|wav|mp3)$/i);
    if (sfxFiles.length > 0) {
      asset.customSfxBlobs = new Map();
      for (const f of sfxFiles) {
        const blob = await f.async('blob');
        asset.customSfxBlobs.set(f.name, URL.createObjectURL(blob));
      }
    }
  }

  return asset;
}

export async function loadWorkshopFromUrl(
  url: string,
  options: LoadWorkshopOptions = {},
  signal?: AbortSignal,
): Promise<WorkshopLoadedAsset> {
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`Failed to fetch workshop item ${url}: ${res.status}`);
  }
  const buffer = await res.arrayBuffer();
  if (/\.petitem(\?|$)/i.test(url) || /\.zip(\?|$)/i.test(url)) {
    return loadPetItemBundle(buffer, options);
  }
  return loadWorkshopGlbBuffer(buffer, {
    idHint: url.split('/').pop() ?? 'workshop_item',
    ...options,
  });
}

export function disposeWorkshopAsset(asset: WorkshopLoadedAsset): void {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  const seenTex = new Set<THREE.Texture>();

  asset.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !seenGeos.has(mesh.geometry)) {
      seenGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) {
      if (!mat || seenMats.has(mat)) continue;
      seenMats.add(mat);
      for (const val of Object.values(mat)) {
        if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
          const tex = val as THREE.Texture;
          if (!seenTex.has(tex)) {
            seenTex.add(tex);
            tex.dispose();
          }
        }
      }
      mat.dispose();
    }
  });

  if (typeof URL !== 'undefined') {
    if (asset.iconUrl) URL.revokeObjectURL(asset.iconUrl);
    if (asset.customSfxBlobs) {
      asset.customSfxBlobs.forEach((url) => URL.revokeObjectURL(url));
    }
  }
}
