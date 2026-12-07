import React from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BED_SPECS, BED_SNAPSHOT_PPM, bedSnapshotCrop, bedView, type BedKind } from '../../lib/desktop/pet/beds';
import { getPetItem, loadItemsManifest } from '../../lib/desktop/pet/petItems';
import { propModelSpec, propSnapshotCrop } from '../../lib/desktop/pet/placedProps';
import { adaptWorkshopMaterials } from '../../lib/desktop/pet/workshop/workshopMaterialAdapter';

type Target = { type: 'bed'; kind: BedKind } | { type: 'prop'; id: string };

function release(root: THREE.Object3D) {
  const resources = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    resources.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      resources.add(material);
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) resources.add(value);
    }
  });
  resources.forEach(resource => resource.dispose());
}

/** The world crop and camera are identical to the saved sprite, but the model stays in memory between edits. */
export function PlacedItemLiveYaw({ item, rotation, rotationX = 0, rotationZ = 0, onReady, frontCanvas }: {
  item: Target;
  rotation: number;
  rotationX?: number;
  rotationZ?: number;
  onReady?: (ready: boolean) => void;
  frontCanvas?: HTMLCanvasElement | null;
}) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const redraw = React.useRef<(() => void) | undefined>(undefined);
  const latest = React.useRef({ rotation, rotationX, rotationZ, onReady, frontCanvas });
  latest.current = { rotation, rotationX, rotationZ, onReady, frontCanvas };
  const [paintedRotation, setPaintedRotation] = React.useState<{ yaw: number; pitch: number; roll: number } | null>(null);
  const type = item.type;
  const kind = item.type === 'bed' ? item.kind : undefined;
  const id = item.type === 'prop' ? item.id : undefined;

  React.useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    latest.current.onReady?.(false);
    setPaintedRotation(null);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: surface, alpha: true, antialias: true, powerPreference: 'low-power' });
    } catch { return; }
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0, 0);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfff6e8, 0xcab8d9, 1.45));
    const key = new THREE.DirectionalLight(0xfff6e8, 1.3);
    key.position.set(1.5, 3, 2.4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xf28bc0, .35);
    rim.position.set(-1.6, 1.2, -1.5);
    scene.add(rim);
    const pivot = new THREE.Group();
    scene.add(pivot);
    let contact: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | undefined;
    let active = true;
    let announced = false;
    const fail = () => {
      if (!active) return;
      announced = false;
      setPaintedRotation(null);
      latest.current.onReady?.(false);
    };
    surface.addEventListener('webglcontextlost', fail);

    void (async () => {
      if (type === 'prop') await loadItemsManifest();
      if (!active) return;
      const spec = kind ? BED_SPECS[kind] : propModelSpec(id!);
      if (!spec.url) return;
      const gltf = await new GLTFLoader().loadAsync(spec.url);
      if (!active) { release(gltf.scene); return; }
      pivot.add(gltf.scene);
      if (id) {
        const box = new THREE.Box3().setFromObject(gltf.scene);
        if (!box.isEmpty() && Math.abs(box.min.y) > .001) gltf.scene.position.y -= box.min.y;
        adaptWorkshopMaterials(gltf.scene);
      }
      pivot.scale.setScalar(spec.widthM);
      const { distanceM, pitch, fovDeg } = bedView(spec);
      const targetY = spec.floorUnits * spec.widthM;
      const fullH = 2 * distanceM * Math.tan(fovDeg * Math.PI / 360) * BED_SNAPSHOT_PPM;
      const fullW = fullH * 4;
      const camera = new THREE.PerspectiveCamera(fovDeg, 4, .05, 25);
      camera.position.set(0, targetY + distanceM * Math.sin(pitch), distanceM * Math.cos(pitch));
      camera.lookAt(0, targetY, 0);
      const hasFront = kind ? spec.frontLip !== false : getPetItem(id!)?.behaviour === 'tunnel';
      const frontClip = new THREE.Plane(new THREE.Vector3(0, 0, 1), -spec.frontClipUnits * spec.widthM);
      if (spec.contactShadow) {
        const texture = document.createElement('canvas');
        texture.width = texture.height = 64;
        const ctx = texture.getContext('2d');
        if (ctx) {
          const shade = ctx.createRadialGradient(32, 32, 3, 32, 32, 31);
          shade.addColorStop(0, 'rgba(40, 26, 19, 0.28)');
          shade.addColorStop(.55, 'rgba(40, 26, 19, 0.17)');
          shade.addColorStop(1, 'rgba(40, 26, 19, 0)');
          ctx.fillStyle = shade;
          ctx.fillRect(0, 0, 64, 64);
          contact = new THREE.Mesh(new THREE.PlaneGeometry(spec.widthM * .98, spec.widthM * .64),
            new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(texture), transparent: true, depthWrite: false }));
          contact.position.set(0, -.003, .016);
          scene.add(contact);
        }
      }
      const up = new THREE.Vector3(0, 1, 0);
      let width = 0, height = 0;
      redraw.current = () => {
        if (!active || renderer.getContext().isContextLost()) return;
        const { rotation: yaw, rotationX: pitch, rotationZ: roll, frontCanvas: front } = latest.current;
        const { minX, minY, w, h, groundLift } = kind
          ? bedSnapshotCrop(kind, yaw, pitch, roll) : propSnapshotCrop(id!, yaw, pitch, roll);
        if (width !== w || height !== h) {
          width = w;
          height = h;
          renderer.setSize(w, h, false);
        }
        camera.setViewOffset(fullW, fullH, fullW / 2 + minX, fullH / 2 + minY, w, h);
        const deg = THREE.MathUtils.degToRad;
        pivot.rotation.set(deg(pitch), deg(yaw), deg(roll), 'YXZ');
        pivot.position.y = groundLift;
        if (contact) {
          contact.rotation.set(-Math.PI / 2, 0, 0);
          contact.rotateOnWorldAxis(up, pivot.rotation.y);
        }
        if (front && hasFront) {
          if (front.width !== w) front.width = w;
          if (front.height !== h) front.height = h;
          const ctx = front.getContext('2d');
          if (ctx) {
            if (contact) contact.visible = false;
            renderer.clippingPlanes = [frontClip];
            renderer.render(scene, camera);
            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(surface, 0, 0);
            renderer.clippingPlanes = [];
            if (contact) contact.visible = true;
          }
        }
        renderer.render(scene, camera);
        setPaintedRotation({ yaw, pitch, roll });
        if (!announced) {
          announced = true;
          latest.current.onReady?.(true);
        }
      };
      redraw.current();
    })().catch(fail);
    return () => {
      active = false;
      redraw.current = undefined;
      surface.removeEventListener('webglcontextlost', fail);
      release(scene);
      renderer.dispose();
    };
  }, [type, kind, id]);

  React.useLayoutEffect(() => { redraw.current?.(); }, [rotation, rotationX, rotationZ, frontCanvas]);

  return <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 block h-full w-full"
    style={{ opacity: paintedRotation === null ? 0 : 1 }} data-testid="placed-item-live-yaw"
    data-live-yaw={paintedRotation?.yaw} data-live-pitch={paintedRotation?.pitch} data-live-roll={paintedRotation?.roll} />;
}
