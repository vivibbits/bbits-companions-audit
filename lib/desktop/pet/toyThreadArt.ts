import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getPetItem } from './petItems';
import { disposeTree, getFallbackToySnapshots, loadGltf, TOY_GLB_URLS } from './toySnapshots';
import type { ToyKind } from './toys';

type ToyThreadStyle = 'yarn' | 'pastel' | 'feather' | 'teaser' | 'moth';
export type ArtPoint = readonly [number, number];
type Sprite = { src: string; size: number; pivot: ArtPoint };
export type ToyThreadArt = {
  body?: Sprite;
  lure?: Sprite;
  pin: ArtPoint;
  cord: number;
  color: string;
  model?: true;
};

export function toyThreadStyle(kind: ToyKind, itemId: string | null): ToyThreadStyle | undefined {
  if (kind === 'yarn') {
    if (itemId === 'workshop-yarn_ball') return 'pastel';
    if (!itemId || itemId === 'desk-yarn') return 'yarn';
  }
  if (kind === 'feather') {
    if (itemId === 'workshop-feather_wand') return 'teaser';
    if (itemId === 'vivi-pet-moth-teaser-wand') return 'moth';
    if (!itemId || itemId === 'desk-feather') return 'feather';
  }
}

const defaults: Record<ToyThreadStyle, Omit<ToyThreadArt, 'body' | 'lure'>> = {
  yarn: { pin: [.25, .24], cord: .72, color: '#ffc1e0' },
  pastel: { pin: [.21, .29], cord: 1.02, color: '#df9bc3' },
  feather: { pin: [.27, -.4], cord: .39, color: '#e3c8a6' },
  teaser: { pin: [.22, -.49], cord: .42, color: '#dcac85' },
  moth: { pin: [.22, -.49], cord: .30, color: '#bf8a56' },
};

export function fallbackThreadArt(style: ToyThreadStyle): ToyThreadArt {
  const images = getFallbackToySnapshots();
  return style === 'yarn' || style === 'pastel'
    ? { ...defaults[style], body: { src: images.yarn, size: 1.12, pivot: [.5, .5] } }
    : { ...defaults[style], lure: { src: fallbackFeathers, size: .38, pivot: [.5, .17] } };
}

const fallbackFeathers = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="8" r="5" fill="#efbc61"/><ellipse cx="16" cy="23" rx="6" ry="13" fill="#9fe6cf" transform="rotate(18 16 23)"/><ellipse cx="24" cy="24" rx="5" ry="12" fill="#f28bc0" transform="rotate(-17 24 24)"/></svg>',
);

/** Imported meshes can combine disconnected parts into one material. Weld only for finding
 * components, keeping the original normals, UV seams and texture coordinates in each sprite. */
function splitMeshes(mesh: THREE.Mesh, loose: (min: THREE.Vector3, max: THREE.Vector3) => boolean) {
  const geometry = mesh.geometry as THREE.BufferGeometry;
  const positions = geometry.getAttribute('position');
  const index = geometry.getIndex();
  if (!index) throw new Error('Expected indexed toy geometry');
  const parents = Array.from({ length: positions.count }, (_, i) => i);
  const find = (vertex: number) => {
    while (parents[vertex] !== vertex) {
      parents[vertex] = parents[parents[vertex]];
      vertex = parents[vertex];
    }
    return vertex;
  };
  const seen = new Map<string, number>();
  const point = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i);
    const key = point.toArray().map(value => Math.round(value * 1e5)).join(',');
    const shared = seen.get(key);
    if (shared !== undefined) parents[find(i)] = find(shared);
    else seen.set(key, i);
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = find(index.getX(i));
    parents[find(index.getX(i + 1))] = a;
    parents[find(index.getX(i + 2))] = a;
  }
  const bounds = new Map<number, THREE.Box3>();
  for (let i = 0; i < positions.count; i++) {
    const part = find(i);
    let box = bounds.get(part);
    if (!box) bounds.set(part, box = new THREE.Box3());
    box.expandByPoint(point.fromBufferAttribute(positions, i));
  }
  const detached = new Set(Array.from(bounds).filter(([, box]) => loose(box.min, box.max)).map(([part]) => part));
  const fixedIndices: number[] = [];
  const looseIndices: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const first = index.getX(i);
    (detached.has(find(first)) ? looseIndices : fixedIndices).push(first, index.getX(i + 1), index.getX(i + 2));
  }
  if (!fixedIndices.length || !looseIndices.length) throw new Error('Missing toy parts');
  const moving = mesh.clone();
  moving.geometry = geometry.clone().setIndex(looseIndices);
  geometry.setIndex(fixedIndices);
  mesh.parent!.add(moving);
  return moving;
}

function named(root: THREE.Object3D, name: string): THREE.Object3D {
  const object = root.getObjectByName(name);
  if (!object) throw new Error(`Missing toy part ${name}`);
  return object;
}

function materialPart(root: THREE.Object3D, name: string): THREE.Mesh {
  let result: THREE.Mesh | undefined;
  root.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh && !Array.isArray(mesh.material) && mesh.material.name === name) result = mesh;
  });
  if (!result) throw new Error(`Missing toy material ${name}`);
  return result;
}

const cache = new Map<ToyThreadStyle, Promise<ToyThreadArt>>();
export function loadToyThreadArt(style: ToyThreadStyle, itemId: string | null): Promise<ToyThreadArt> {
  const saved = cache.get(style);
  if (saved) return saved;
  const loading = (async (): Promise<ToyThreadArt> => {
    const fallback = fallbackThreadArt(style);
    const url = itemId ? getPetItem(itemId)?.glb : TOY_GLB_URLS[style === 'yarn' ? 'yarn' : 'feather'];
    if (!url || typeof document === 'undefined') return fallback;
    let renderer: THREE.WebGLRenderer | undefined;
    const scene = new THREE.Scene();
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
      renderer.setSize(192, 192, false);
      renderer.setClearColor(0, 0);
      scene.add(new THREE.HemisphereLight(0xfff6e8, 0xcab8d9, 2));
      const key = new THREE.DirectionalLight(0xfff6e8, 1.5);
      key.position.set(1.5, 2.5, 2.2);
      scene.add(key);
      const root = await loadGltf(new GLTFLoader(), url);
      scene.add(root);
      if (style === 'teaser') root.rotation.y -= .5;
      if (style === 'yarn') root.rotation.set(.32, -.45, 0);
      scene.updateMatrixWorld(true);
      const capture = (center: THREE.Vector3, span: number, size: number, pivot = center): Sprite => {
        const camera = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, .01, 30);
        camera.position.copy(center).z += 4;
        camera.lookAt(center);
        renderer!.render(scene, camera);
        return { src: renderer!.domElement.toDataURL('image/png'), size,
          pivot: [.5 + (pivot.x - center.x) / span, .5 - (pivot.y - center.y) / span] };
      };

      if (style === 'yarn' || style === 'pastel') {
        if (style === 'yarn') {
          splitMeshes(materialPart(root, 'Toy_YarnLight'), (_, max) => max.x > .2).visible = false;
        } else {
          named(root, 'strand_0').visible = false;
        }
        const center = style === 'yarn' ? new THREE.Vector3() : named(root, 'yarn_core').getWorldPosition(new THREE.Vector3());
        return { ...fallback, model: true, body: capture(center, style === 'yarn' ? .236 : 1.19, 1) };
      }

      let lure: THREE.Object3D;
      let pivot: THREE.Vector3;
      let lureCenter: THREE.Vector3;
      let span: number;
      let body: Sprite | undefined;
      let pin = fallback.pin;
      if (style === 'feather') {
        const cord = materialPart(root, 'Toy_String');
        pivot = cord.localToWorld(new THREE.Vector3(0, 0, -.16));
        cord.visible = false;
        lureCenter = cord.localToWorld(new THREE.Vector3(0, 0, -.045));
        span = .26;
      } else {
        let grip: THREE.Vector3;
        let hook: THREE.Vector3;
        let center: THREE.Vector3;
        let bodySpan: number;
        if (style === 'teaser') {
          const rod = named(root, 'wand_rod');
          const tether = named(root, 'wand_str_0');
          hook = tether.getWorldPosition(new THREE.Vector3());
          grip = rod.localToWorld(new THREE.Vector3(0, .18, 0));
          lure = named(root, 'feather_tip');
          pivot = lure.getWorldPosition(new THREE.Vector3());
          scene.attach(lure);
          tether.visible = false;
          lureCenter = new THREE.Box3().setFromObject(lure).getCenter(new THREE.Vector3());
          span = .66;
          center = grip.clone().lerp(hook, .48);
          bodySpan = 1.58;
        } else {
          const rod = named(root, 'vivi-pet-moth-teaser-wand') as THREE.Mesh;
          lure = splitMeshes(rod, min => min.y > .65);
          grip = rod.localToWorld(new THREE.Vector3(-.35, .22, 0));
          hook = rod.localToWorld(new THREE.Vector3(.04, 1.22, 0));
          pivot = rod.localToWorld(new THREE.Vector3(.15, 1.10, -.12));
          lureCenter = rod.localToWorld(new THREE.Vector3(.15, .88, -.09));
          span = .78;
          center = rod.localToWorld(new THREE.Vector3(-.18, .65, 0));
          bodySpan = 1.46;
          scene.attach(lure);
        }
        lure.visible = false;
        body = capture(center, bodySpan, .88, grip);
        pin = [(hook.x - grip.x) / bodySpan * body.size, (grip.y - hook.y) / bodySpan * body.size];
        root.visible = false;
        lure.visible = true;
      }
      const ornament = capture(lureCenter, span, style === 'moth' ? .48 : .40, pivot);
      return { ...fallback, model: true, body, lure: ornament, pin };
    } catch {
      return fallback;
    } finally {
      disposeTree(scene);
      renderer?.dispose();
      renderer?.forceContextLoss();
    }
  })();
  cache.set(style, loading);
  return loading;
}
