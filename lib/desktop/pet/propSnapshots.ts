import * as THREE from 'three';
import { placementAngleKey } from './placementOrientation';
import { loadSnapshotModel, renderPlacedModel, type BedSnapshot } from './bedSnapshots';
import { baseItemId, DEV_TASK_DESK_ID, getPetItem, loadItemsManifest } from './petItems';
import { propModelSpec, propSnapshotCrop } from './placedProps';
import { adaptWorkshopMaterials } from './workshop/workshopMaterialAdapter';

export type PropModelStatus = 'loading' | 'ready' | 'failed' | 'unavailable';
export type PropSnapshot = BedSnapshot & { modelStatus?: PropModelStatus };
const cache = new Map<string, Promise<PropSnapshot>>();
const SNAPSHOT_CACHE_LIMIT = 32;
export function fallbackPropSnapshot(id: string): BedSnapshot {
  if (baseItemId(id) === DEV_TASK_DESK_ID) return { back: getPetItem(id)?.icon ?? '', front: '' };
  const tunnel = getPetItem(id)?.behaviour === 'tunnel';
  const svg = (s: string) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">${s}</svg>`);
  return { back: svg(tunnel ? '<path d="M5 75V35Q5 5 60 5T115 35V75H94V36Q94 20 60 20T26 36V75Z" fill="#c1b1d9"/>' : '<path d="M10 75V32Q60 2 110 32V75Z" fill="#c1b1d9"/><ellipse cx="60" cy="32" rx="50" ry="16" fill="#f5d4e1"/>'),
    front: svg(tunnel ? '<path d="M5 75V35Q5 5 60 5T115 35V75H94V36Q94 20 60 20T26 36V75Z" fill="#c1b1d9"/>' : '') };
}
export function propSnapshotKey(id: string, rotation = 0, rotationX = 0, rotationZ = 0): string {
  return `${baseItemId(id)}:${placementAngleKey(rotation,rotationX,rotationZ)}`;
}

export function loadPropSnapshot(id: string, rotation = 0, rotationX = 0, rotationZ = 0): Promise<PropSnapshot> {
  const key = propSnapshotKey(id, rotation,rotationX,rotationZ);
  const cached = cache.get(key);
  if (cached) {
    cache.delete(key);
    cache.set(key, cached);
    return cached;
  }
  const promise = (async (): Promise<PropSnapshot> => {
    const fallback = fallbackPropSnapshot(id);
    if (typeof document === 'undefined') return fallback;
    await loadItemsManifest();
    let renderer: THREE.WebGLRenderer | null = null;
    let downloaded = false;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), alpha: true, antialias: true,
        preserveDrawingBuffer: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(1); renderer.outputColorSpace = THREE.SRGBColorSpace;
      const spec = propModelSpec(id);
      const gltf = await loadSnapshotModel(spec.url);
      downloaded = true;
      const box = new THREE.Box3().setFromObject(gltf.scene);
      if (!box.isEmpty() && Math.abs(box.min.y) > 0.001) {
        gltf.scene.position.y += -box.min.y;
      }
      adaptWorkshopMaterials(gltf.scene);
      const pivot = new THREE.Group();
      const crop=propSnapshotCrop(id,rotation,rotationX,rotationZ);
      pivot.rotation.set(THREE.MathUtils.degToRad(rotationX),THREE.MathUtils.degToRad(rotation),THREE.MathUtils.degToRad(rotationZ),'YXZ');
      pivot.position.y=crop.groundLift;
      pivot.add(gltf.scene);
      return renderPlacedModel(renderer,pivot,spec,crop,getPetItem(id)?.behaviour === 'tunnel');
    } catch { return { ...fallback, modelStatus: downloaded || !renderer ? 'unavailable' : 'failed' }; }
    finally { renderer?.dispose(); }
  })();
  cache.set(key, promise);
  // Temporary failures must not become permanent cached placeholders.
  void promise.then(result => {
    if (result.modelStatus && cache.get(key) === promise) cache.delete(key);
  }, () => { if (cache.get(key) === promise) cache.delete(key); });
  if (cache.size > SNAPSHOT_CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return promise;
}
