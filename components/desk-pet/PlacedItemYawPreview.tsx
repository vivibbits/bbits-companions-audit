import React from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { isRadioAppearancePreviewing, radioPlaybackAppearance, subscribeRadioAppearance } from '../../lib/desktop/pet/radioAppearance';
import { SignalBloomBeat } from '../../lib/desktop/pet/workshop/signalBloomBeat';

function release(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  geometries.forEach(item => item.dispose());
  materials.forEach(item => item.dispose());
  textures.forEach(item => item.dispose());
}

/** Renders the exact placed asset locally. Reuses one scene while the yaw slider moves. */
export function PlacedItemYawPreview({ url, rotation, rotationX = 0, rotationZ = 0, fallbackSrc, radioId }: {
  url: string;
  rotation: number;
  rotationX?: number;
  rotationZ?: number;
  fallbackSrc?: string;
  radioId?: string;
}) {
  const canvas = React.useRef<HTMLCanvasElement | null>(null);
  const redraw = React.useRef<(() => void) | null>(null);
  const angle = React.useRef({ rotation, rotationX, rotationZ });
  const frame = React.useRef(0);
  const [ready, setReady] = React.useState(false);
  angle.current = { rotation, rotationX, rotationZ };

  React.useEffect(() => {
    setReady(false);
    const surface = canvas.current;
    if (!surface || !url) return;
    // A non-WebGL environment keeps the last known item image instead.
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: surface, alpha: true, antialias: true, stencil: !!radioId, powerPreference: 'low-power' });
    } catch { return; }
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, .03, 40);
    const pivot = new THREE.Group();
    scene.add(pivot);
    scene.add(new THREE.HemisphereLight(0xfff6e8, 0xd0bfc9, 1.65));
    const key = new THREE.DirectionalLight(0xfff6e8, 1.45);
    key.position.set(2, 4, 3);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xf0e8ff, .55);
    fill.position.set(-3, 2, 1);
    scene.add(fill);
    renderer.setClearColor(0, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));

    let model: THREE.Object3D | undefined;
    let stopping = false;
    let sizeX = 0, sizeY = 0;
    let radio: SignalBloomBeat | null = null;
    let frameAt = performance.now();
    let animateUntil = 0;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const paint = (now = performance.now()) => {
      frame.current = 0;
      if (stopping || !model) return;
      const width = Math.max(1, surface.clientWidth), height = Math.max(1, surface.clientHeight);
      if (sizeX !== width || sizeY !== height) {
        sizeX = width; sizeY = height;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        const distance = Math.max(3.75, 3.75 / camera.aspect);
        camera.position.set(0, distance * Math.sin(Math.PI * .145), distance * Math.cos(Math.PI * .145));
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
      }
      const { rotation: yaw, rotationX: pitch, rotationZ: roll } = angle.current;
      const deg = THREE.MathUtils.degToRad;
      pivot.rotation.set(deg(pitch), deg(yaw), deg(roll), 'YXZ');
      if (radio && radioId) {
        const playing = isRadioAppearancePreviewing(radioId, now);
        if (playing && !reduced.matches) animateUntil = now + 700;
        radio.tick(THREE.MathUtils.clamp((now-frameAt)/1000,.016,.06), playing, undefined, reduced.matches,
          radioPlaybackAppearance(radioId, now));
        frameAt = now;
      }
      renderer.render(scene, camera);
      if (now < animateUntil) requestPaint();
    };
    const requestPaint = () => { if (!frame.current) frame.current = requestAnimationFrame(paint); };
    redraw.current = requestPaint;
    const unsubscribe = radioId ? subscribeRadioAppearance(requestPaint) : undefined;
    let resize: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      resize = new ResizeObserver(requestPaint);
      resize.observe(surface);
    }
    new GLTFLoader().load(url, gltf => {
      if (stopping) { release(gltf.scene); return; }
      model = gltf.scene;
      const holder = new THREE.Group();
      holder.add(model);
      const bounds = new THREE.Box3().setFromObject(model, true);
      if (bounds.isEmpty()) return;
      const center = bounds.getCenter(new THREE.Vector3());
      const sphere = bounds.getBoundingSphere(new THREE.Sphere());
      const scale = 0.76 / Math.max(.01, sphere.radius);
      holder.scale.setScalar(scale);
      holder.position.copy(center).multiplyScalar(-scale);
      pivot.add(holder);
      if (radioId) radio = SignalBloomBeat.create(model, gltf.animations.find(clip => clip.name === 'Bloom_Open'),
        renderer.getContext().getContextAttributes()?.stencil ?? false);
      paint();
      setReady(true);
    }, undefined, () => { if (!stopping) setReady(false); });

    return () => {
      stopping = true;
      redraw.current = null;
      resize?.disconnect();
      unsubscribe?.();
      if (frame.current) cancelAnimationFrame(frame.current);
      frame.current = 0;
      radio?.dispose();
      if (model) release(model);
      // The canvas can be reused by React Strict Mode on the next effect pass.
      renderer.dispose();
    };
  }, [url, radioId]);

  React.useEffect(() => { redraw.current?.(); }, [rotation, rotationX, rotationZ]);

  return <div className="relative h-full w-full" aria-hidden="true">
    {!ready && fallbackSrc ? <img src={fallbackSrc} alt="" className="absolute inset-0 h-full w-full object-contain" draggable={false} /> : null}
    <canvas ref={canvas} className="absolute inset-0 h-full w-full" style={{ opacity: ready ? 1 : 0 }}
      data-testid="placed-item-yaw-preview" data-preview-angle={ready ? rotation : undefined}
      data-preview-pitch={ready ? rotationX : undefined} data-preview-roll={ready ? rotationZ : undefined} />
  </div>;
}
