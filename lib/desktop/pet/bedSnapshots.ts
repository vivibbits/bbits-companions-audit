import * as THREE from 'three';
import { placementAngleKey } from './placementOrientation';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  BED_KINDS,
  BED_SPECS,
  BED_SNAPSHOT_PPM,
  bedView,
  bedSnapshotCrop,
  type BedKind,
  type BedModelSpec,
} from './beds';

/**
 * Each bed is rendered once into two transparent images with the layout's own camera:
 * `back` is the whole bed (drawn under the cat) and `front` is only the near rim
 * (drawn over her while she is in that bed, so she sits inside it, not on its lip).
 */
export interface BedSnapshot {
  back: string;
  front: string;
}

function emptySvg(): string {
  return 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
}

/** Soft placeholder ellipse while the GLB loads or when WebGL is unavailable (tests). */
function fallbackSnapshot(kind: BedKind): BedSnapshot {
  const fill = kind === 'paw' ? '#7f93c2' : '#e8c39a';
  const inner = kind === 'paw' ? '#e9e6ea' : '#f3dcc0';
  return {
    back:
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40" preserveAspectRatio="none"><ellipse cx="50" cy="22" rx="48" ry="17" fill="${fill}"/><ellipse cx="50" cy="18" rx="38" ry="11" fill="${inner}"/></svg>`,
      ),
    front: emptySvg(),
  };
}

export function getFallbackBedSnapshots(): Record<BedKind, BedSnapshot> {
  return { paw: fallbackSnapshot('paw'), tray: fallbackSnapshot('tray'), 'unity-pet-bed': fallbackSnapshot('unity-pet-bed'), 'unity-room-bed': fallbackSnapshot('unity-room-bed') };
}

function disposeTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) {
      for (const val of Object.values(mat)) {
        if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) (val as THREE.Texture).dispose();
      }
      mat.dispose();
    }
  });
}

/** Shared bed/placeable back/front snapshot pipeline, using the layout's own projection. */
export function renderPlacedModel(renderer: THREE.WebGLRenderer, root: THREE.Group, spec: BedModelSpec,
  crop: { minX: number; minY: number; w: number; h: number }, withFront = true): BedSnapshot {
  const { minX, minY, w, h } = crop;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6e8, 0xcab8d9, 1.45));
  const key = new THREE.DirectionalLight(0xfff6e8, 1.3);
  key.position.set(1.5, 3.0, 2.4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xf28bc0, 0.35);
  rim.position.set(-1.6, 1.2, -1.5);
  scene.add(rim);

  root.scale.setScalar(spec.widthM);
  scene.add(root);

  const { distanceM, pitch, fovDeg } = bedView(spec);
  const targetY = spec.floorUnits * spec.widthM;
  const fullH = 2 * distanceM * Math.tan(fovDeg * Math.PI / 360) * BED_SNAPSHOT_PPM;
  const fullW = fullH * 4;
  const camera = new THREE.PerspectiveCamera(fovDeg, 4, 0.05, 25);
  camera.position.set(0, targetY + distanceM * Math.sin(pitch), distanceM * Math.cos(pitch));
  camera.lookAt(0, targetY, 0);
  camera.setViewOffset(fullW, fullH, fullW / 2 + minX, fullH / 2 + minY, w, h);
  camera.updateProjectionMatrix();

  renderer.setSize(w, h, false);
  renderer.setClearColor(0x000000, 0);

  let contact: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | undefined;
  if (spec.contactShadow) {
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = shadowCanvas.height = 64;
    const ctx = shadowCanvas.getContext('2d');
    if (ctx) {
      const shade = ctx.createRadialGradient(32, 32, 3, 32, 32, 31);
      shade.addColorStop(0, 'rgba(40, 26, 19, 0.28)');
      shade.addColorStop(.55, 'rgba(40, 26, 19, 0.17)');
      shade.addColorStop(1, 'rgba(40, 26, 19, 0)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, 64, 64);
      const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false });
      contact = new THREE.Mesh(new THREE.PlaneGeometry(spec.widthM * .98, spec.widthM * .64), mat);
      contact.rotation.x = -Math.PI / 2;
      contact.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), root.rotation.y);
      contact.position.set(0, -.003, .016);
      scene.add(contact);
    }
  }
  renderer.clippingPlanes = [];
  renderer.render(scene, camera);
  if (contact) {
    scene.remove(contact);
    contact.geometry.dispose();
    contact.material.map?.dispose();
    contact.material.dispose();
  }
  const back = renderer.domElement.toDataURL('image/png');

  // Front lip only: keep geometry nearer the viewer than the inner wall.
  renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 0, 1), -spec.frontClipUnits * spec.widthM)];
  if (withFront) renderer.render(scene, camera);
  const front = withFront ? renderer.domElement.toDataURL('image/png') : emptySvg();
  renderer.clippingPlanes = [];

  scene.remove(root);
  disposeTree(root);
  return { back, front };
}

let cachedPromise: Promise<Record<BedKind, BedSnapshot>> | null = null;

/** Renders both beds once with a temporary WebGL renderer, then disposes it. */
export function loadBedSnapshots(): Promise<Record<BedKind, BedSnapshot>> {
  if (cachedPromise) return cachedPromise;
  cachedPromise = (async () => {
    const result = getFallbackBedSnapshots();
    if (typeof document === 'undefined') return result;
    const canvas = document.createElement('canvas');
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    } catch {
      return result;
    }
    try {
      renderer.setPixelRatio(1);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      const loader = new GLTFLoader();
      for (const kind of BED_KINDS) {
        try {
          const gltf = await loader.loadAsync(BED_SPECS[kind].url);
          const spec = BED_SPECS[kind];
          const snap = renderPlacedModel(renderer, gltf.scene, spec, bedSnapshotCrop(kind), spec.frontLip !== false);
          if (snap.back.startsWith('data:image/png')) result[kind] = snap;
        } catch {
          // Keep the placeholder for this bed.
        }
      }
    } finally {
      renderer.dispose();
    }
    return result;
  })();
  return cachedPromise;
}

const rotatedBeds = new Map<string, Promise<BedSnapshot>>();

export function bedSnapshotKey(kind: BedKind, rotation = 0, rotationX = 0, rotationZ = 0): string {
  return kind + ':' + placementAngleKey((Math.round(rotation) % 360 + 360) % 360,rotationX,rotationZ);
}

/** Bakes a turned copy only when its angle is committed, not on each pointer move. */
export function loadBedSnapshot(kind: BedKind, rotation = 0, rotationX = 0, rotationZ = 0): Promise<BedSnapshot> {
  const yaw = (Math.round(rotation) % 360 + 360) % 360;
  if (!yaw && !rotationX && !rotationZ) return loadBedSnapshots().then(s => s[kind]);
  const cacheKey = bedSnapshotKey(kind, yaw,rotationX,rotationZ);
  const previous = rotatedBeds.get(cacheKey);
  if (previous) return previous;
  const result = (async () => {
    if (typeof document === 'undefined') return fallbackSnapshot(kind);
    let renderer: THREE.WebGLRenderer | undefined;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(1);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      const spec = BED_SPECS[kind];
      const model = await new GLTFLoader().loadAsync(spec.url);
      const pivot = new THREE.Group();
      pivot.add(model.scene);
      const crop = bedSnapshotCrop(kind, yaw, rotationX, rotationZ);
      pivot.rotation.set(THREE.MathUtils.degToRad(rotationX),THREE.MathUtils.degToRad(yaw),THREE.MathUtils.degToRad(rotationZ),'YXZ');
      pivot.position.y=crop.groundLift;
      return renderPlacedModel(renderer,pivot,spec,crop,spec.frontLip !== false);
    } catch {
      return (await loadBedSnapshots())[kind];
    } finally {
      renderer?.dispose();
      renderer?.forceContextLoss();
    }
  })();
  if (rotatedBeds.size >= 32) rotatedBeds.delete(rotatedBeds.keys().next().value!);
  rotatedBeds.set(cacheKey, result);
  return result;
}

export function resetBedSnapshotCacheForTests(): void {
  cachedPromise = null;
  rotatedBeds.clear();
}
