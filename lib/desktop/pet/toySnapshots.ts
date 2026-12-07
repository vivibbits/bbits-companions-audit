import { getPetItem, getItemManifest, loadItemsManifest } from './petItems';
import { adaptWorkshopMaterials } from './workshop/workshopMaterialAdapter';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ToyKind } from './toys';

export type RenderableToyKind = Exclude<ToyKind, 'none'>;

export const TOY_GLB_URLS: Record<RenderableToyKind, string> = {
  yarn: '/pets/little-vivi/toys/Yarn.glb',
  feather: '/pets/little-vivi/toys/FeatherWand.glb',
  treat: '/pets/little-vivi/toys/FishTreat.glb',
};

const SNAPSHOT_SIZE = 128;

/** Crisp fallback SVG data URLs used when WebGL is unavailable (e.g. jsdom tests) or while loading. */
const FALLBACK_SVG_URLS: Record<RenderableToyKind, string> = {
  yarn:
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="24" fill="#F28BC0" stroke="#FFF6E8" stroke-width="3"/><path d="M14 26c12-6 26-2 36 8M12 36c14-2 28 4 38 12M24 12c2 14 8 28 18 38" fill="none" stroke="#FFC7E2" stroke-width="3" stroke-linecap="round"/></svg>`,
    ),
  feather:
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><line x1="56" y1="8" x2="26" y2="38" stroke="#FFF6E8" stroke-width="3.5" stroke-linecap="round"/><circle cx="25" cy="39" r="4" fill="#F2C14E"/><ellipse cx="18" cy="48" rx="9" ry="4" transform="rotate(-35 18 48)" fill="#9FE6CF"/><ellipse cx="22" cy="52" rx="8" ry="3.5" transform="rotate(-15 22 52)" fill="#F28BC0"/></svg>`,
    ),
  treat:
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 48"><polygon points="48,24 60,14 58,24 60,34" fill="#F4B183"/><ellipse cx="28" cy="24" rx="20" ry="11" fill="#F4B183" stroke="#FFF6E8" stroke-width="2.5"/><path d="M22 14v20M30 14v20" stroke="#8A5A3B" stroke-width="2.5" stroke-linecap="round"/><circle cx="15" cy="21" r="2.2" fill="#8A5A3B"/></svg>`,
    ),
};

export function getFallbackToySnapshots(): Record<RenderableToyKind, string> {
  return { ...FALLBACK_SVG_URLS };
}

export function disposeTree(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !geometries.has(mesh.geometry)) {
      geometries.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    if (!mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || materials.has(mat)) continue;
      materials.add(mat);
      for (const val of Object.values(mat)) {
        if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
          const tex = val as THREE.Texture;
          if (!textures.has(tex)) {
            textures.add(tex);
            tex.dispose();
          }
        }
      }
      mat.dispose();
    }
  });
}

export function loadGltf(loader: GLTFLoader, url: string): Promise<THREE.Group> {
  return new Promise((resolve, reject) => {
    loader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
  });
}

function frameAndRenderToy(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  pivot: THREE.Group,
  kind: RenderableToyKind,
  root: THREE.Group,
  itemId: string | null = null,
): string {
  pivot.clear();
  pivot.rotation.set(0, 0, 0);
  pivot.position.set(0, 0, 0);
  pivot.add(root);

  if (itemId) {
    root.rotation.set(0, 0, 0);
  } else if (kind === 'yarn') {
    // Rotate slightly so both pink bands and yarn tail read cleanly while keeping ball center at origin.
    root.rotation.set(0.32, -0.45, 0);
  } else if (kind === 'feather') {
    root.rotation.set(0.25, 0.25, -0.62);
  } else {
    root.rotation.set(0.45, 1.35, -0.2);
  }

  pivot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  if (kind === 'yarn' && !itemId) {
    // Keep the sphere origin centered so CSS rotation spins around the ball center without wobble.
    root.position.set(0, 0, 0);
  } else {
    root.position.sub(center);
  }

  const maxDim = Math.max(size.x, size.y, size.z, 0.08);
  const fovRad = (camera.fov * Math.PI) / 180;
  const dist = (maxDim / 2 / Math.tan(fovRad / 2)) * (kind === 'yarn' ? 1.05 : 1.18);
  camera.position.set(0, 0, dist);
  camera.lookAt(0, 0, 0);

  let renderCamera: THREE.Camera = camera;
  if (itemId) {
    // Exactly the same square projection used by getToyRenderAnchor (front, +Y up).
    const span = maxDim * 1.16;
    // N1 foods rest on the floor: sit the model on the frame's bottom edge (the toy box is bottom-anchored).
    if (getPetItem(itemId)?.food) root.position.y -= span / 2 - size.y / 2 - span * 0.03;
    const ortho = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, .01, 100);
    ortho.position.set(0, 0, Math.max(3, span * 2));
    ortho.lookAt(0, 0, 0);
    renderCamera = ortho;
  }
  renderer.render(scene, renderCamera);
  const dataUrl = renderer.domElement.toDataURL('image/png');
  pivot.remove(root);
  disposeTree(root);
  return dataUrl;
}

const snapshotCache = new Map<string, Promise<string>>();
/** No asset loads happen at module evaluation or when asking for fallbacks. */
export function loadToySnapshot(kind: RenderableToyKind, itemId: string | null = null): Promise<string> {
  const key = itemId ?? kind;
  const cached = snapshotCache.get(key);
  if (cached) return cached;
  const promise = (async () => {
    const fallback = getFallbackToySnapshots()[kind];
    if (typeof document === 'undefined') return fallback;
    if (itemId) await loadItemsManifest();
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), alpha: true, antialias: true,
        preserveDrawingBuffer: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(1);
      renderer.setSize(SNAPSHOT_SIZE, SNAPSHOT_SIZE, false);
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xfff6e8, 0xcab8d9, 1.45));
      const keyLight = new THREE.DirectionalLight(0xfff6e8, 1.25);
      keyLight.position.set(1.5, 2.5, 2.2);
      scene.add(keyLight);
      const pivot = new THREE.Group(); scene.add(pivot);
      const url = itemId ? getItemManifest(itemId)?.glb ?? getPetItem(itemId)?.glb : TOY_GLB_URLS[kind];
      if (!url) return fallback;
      const root = await loadGltf(new GLTFLoader(), url);
      adaptWorkshopMaterials(root);
      const png = frameAndRenderToy(renderer, scene, new THREE.PerspectiveCamera(28, 1, .02, 100), pivot, kind, root, itemId);
      scene.clear();
      return png;
    } catch { return fallback; }
    finally { renderer?.dispose(); }
  })();
  snapshotCache.set(key, promise);
  return promise;
}
/** Compatibility API: selecting no toy returns fallbacks and performs no fetches. */
export async function loadToySnapshots(selected?: RenderableToyKind): Promise<Record<RenderableToyKind, string>> {
  const result = getFallbackToySnapshots();
  if (selected) result[selected] = await loadToySnapshot(selected);
  return result;
}
export function resetToySnapshotCacheForTests(): void { snapshotCache.clear(); }
