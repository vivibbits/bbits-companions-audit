import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { WorkAreaRect } from '../../lib/desktop/pet/perch';
import { getPetItem, isDecoratableTreePropId } from '../../lib/desktop/pet/petItems';
import {
  DEFAULT_TREE_DECOR_CONFIG,
  type CustomTreeOrnament,
  type CustomTreeOrnamentKind,
  type TreeDecorConfig,
} from '../../lib/desktop/pet/settings';
import { SmartObjectInstance, loadWorkshopFromUrl } from '../../lib/desktop/pet/workshop';
import { DeskPetTreeDecorPanel } from './DeskPetTreeDecorPanel';

const CAMERA_PRESETS = {
  Front: { pos: [0, 0.72, 2.35] as const, target: [0, 0.65, 0] as const },
  Side: { pos: [2.35, 0.72, 0] as const, target: [0, 0.65, 0] as const },
  Back: { pos: [0, 0.72, -2.35] as const, target: [0, 0.65, 0] as const },
  Top: { pos: [0, 2.75, 0.35] as const, target: [0, 0.65, 0] as const },
  Reset: { pos: [0.45, 0.85, 2.25] as const, target: [0, 0.65, 0] as const },
};

const CLICK_PLACE_MODES: ReadonlyArray<{
  id: CustomTreeOrnamentKind | 'off';
  label: string;
  defaultColor: string;
}> = [
  { id: 'off', label: 'Orbit only', defaultColor: '#ffffff' },
  { id: 'bow', label: 'Bow', defaultColor: '#f48fb1' },
  { id: 'bells', label: 'Bells', defaultColor: '#eab308' },
  { id: 'bauble', label: 'Bauble', defaultColor: '#f48fb1' },
  { id: 'mikan', label: 'Mikan', defaultColor: '#f97316' },
  { id: 'light', label: 'Light', defaultColor: '#ffe8b8' },
  { id: 'star', label: 'Star', defaultColor: '#ffd75e' },
];

function initialStudioPos(workAreas: readonly WorkAreaRect[]): { left: number; top: number } {
  const wa = workAreas[0] ?? {
    x: 0,
    y: 0,
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 760,
  };
  const winW = Math.min(780, Math.max(320, wa.w - 24));
  const winH = Math.min(580, Math.max(320, wa.h - 24));
  return {
    left: Math.max(12, Math.round(wa.x + (wa.w - winW) / 2)),
    top: Math.max(12, Math.round(wa.y + (wa.h - winH) / 2)),
  };
}

export interface DeskPetTreeStudioWindowProps {
  propId: string;
  value?: TreeDecorConfig;
  workAreas: readonly WorkAreaRect[];
  onChange: (next: TreeDecorConfig) => void;
  onClose: () => void;
}

/**
 * Dedicated floating 3D studio window for inspecting & decorating holiday trees in 360°:
 * OrbitControls (rotate, pan, zoom), live lights/VFX, and optional click-on-tree placement.
 */
export function DeskPetTreeStudioWindow({
  propId,
  value,
  workAreas,
  onChange,
  onClose,
}: DeskPetTreeStudioWindowProps) {
  const item = getPetItem(propId);
  const isDiy = isDecoratableTreePropId(propId);

  const [darkBg, setDarkBg] = React.useState(true);
  const [webglUnavailable, setWebglUnavailable] = React.useState(false);
  const [placeKind, setPlaceKind] = React.useState<CustomTreeOrnamentKind | 'off'>('off');
  const [winPos, setWinPos] = React.useState<{ left: number; top: number }>(() =>
    initialStudioPos(workAreas),
  );

  const dragRef = React.useRef<{ startX: number; startY: number; origLeft: number; origTop: number } | null>(null);
  const pointerDownPosRef = React.useRef<{ x: number; y: number } | null>(null);
  const viewportWrapRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  const sceneRef = React.useRef<THREE.Scene | null>(null);
  const cameraRef = React.useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = React.useRef<OrbitControls | null>(null);
  const instanceRef = React.useRef<SmartObjectInstance | null>(null);

  const valueRef = React.useRef(value);
  valueRef.current = value;
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;
  const placeKindRef = React.useRef(placeKind);
  placeKindRef.current = placeKind;

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  React.useEffect(() => {
    const scene = sceneRef.current;
    if (scene) {
      scene.background = new THREE.Color(darkBg ? '#161926' : '#f1eff8');
    }
  }, [darkBg]);

  React.useEffect(() => {
    instanceRef.current?.setTreeDecor(value ?? DEFAULT_TREE_DECOR_CONFIG);
  }, [value]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = viewportWrapRef.current;
    if (!canvas || !wrap || !item?.glb) return;

    let disposed = false;
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: false,
        antialias: true,
        powerPreference: 'low-power',
      });
    } catch {
      renderer = null;
    }

    if (!renderer) {
      setWebglUnavailable(true);
      return;
    }
    setWebglUnavailable(false);

    const w0 = Math.max(240, wrap.clientWidth || 460);
    const h0 = Math.max(240, wrap.clientHeight || 460);
    renderer.setPixelRatio(Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 1.75));
    renderer.setSize(w0, h0, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(darkBg ? '#161926' : '#f1eff8');
    sceneRef.current = scene;

    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d2e6, 2.0));
    const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.65);
    keyLight.position.set(1.8, 3.0, 2.5);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.8);
    fillLight.position.set(-1.5, 1.2, 2.0);
    scene.add(fillLight);

    const grid = new THREE.GridHelper(2.4, 12, 0x5b617a, 0x35394b);
    grid.position.y = 0.001;
    scene.add(grid);

    const camera = new THREE.PerspectiveCamera(34, w0 / h0, 0.05, 30);
    camera.position.set(
      CAMERA_PRESETS.Reset.pos[0],
      CAMERA_PRESETS.Reset.pos[1],
      CAMERA_PRESETS.Reset.pos[2],
    );
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enableRotate = true;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.enableZoom = true;
    controls.minDistance = 0.7;
    controls.maxDistance = 5.0;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    controls.target.set(
      CAMERA_PRESETS.Reset.target[0],
      CAMERA_PRESETS.Reset.target[1],
      CAMERA_PRESETS.Reset.target[2],
    );
    controls.update();
    controlsRef.current = controls;

    let instance: SmartObjectInstance | null = null;
    let rafId = 0;
    let lastMs = performance.now();

    void (async () => {
      try {
        const asset = await loadWorkshopFromUrl(item.glb, { idHint: propId });
        if (disposed) {
          new SmartObjectInstance(propId, asset).dispose();
          return;
        }
        scene.add(asset.root);
        instance = new SmartObjectInstance(propId, asset);
        instance.startIdle();
        instance.setTreeDecor(valueRef.current ?? DEFAULT_TREE_DECOR_CONFIG);
        instanceRef.current = instance;
      } catch {
        // Ignore offline/jsdom GLB fetch failure cleanly
      }
    })();

    const resizeToContainer = () => {
      if (disposed || !renderer || !wrap) return;
      const w = Math.max(240, wrap.clientWidth || 460);
      const h = Math.max(240, wrap.clientHeight || 460);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    const resizeObs =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(resizeToContainer)
        : null;
    resizeObs?.observe(wrap);

    const tick = (nowMs: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      instanceRef.current?.update(dt, 0, 0);
      controls.update();
      renderer!.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      resizeObs?.disconnect();
      instanceRef.current = null;
      instance?.dispose();
      scene.remove(grid);
      grid.geometry.dispose();
      (grid.material as THREE.Material).dispose();
      controls.dispose();
      controlsRef.current = null;
      cameraRef.current = null;
      sceneRef.current = null;
      renderer.dispose();
    };
    // `darkBg` syncs in its own effect without resetting OrbitControls or WebGL context
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propId, item?.glb]);

  const applyCameraPreset = (preset: keyof typeof CAMERA_PRESETS) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const { pos, target } = CAMERA_PRESETS[preset];
    cam.position.set(pos[0], pos[1], pos[2]);
    ctrl.target.set(target[0], target[1], target[2]);
    ctrl.update();
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const start = pointerDownPosRef.current;
    pointerDownPosRef.current = null;
    const mode = placeKindRef.current;
    if (!isDiy || mode === 'off' || e.button !== 0 || !start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) return;

    const cam = cameraRef.current;
    const inst = instanceRef.current;
    const canvas = canvasRef.current;
    if (!cam || !inst || !canvas) return;
    const foliage = inst.asset.modelRoot.getObjectByName('Tree_Foliage');
    if (!foliage) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, cam);
    const hits = raycaster.intersectObject(foliage, true);
    if (hits.length === 0) return;

    const pt = inst.asset.modelRoot.worldToLocal(hits[0].point.clone());
    const height = Number(Math.max(0.15, Math.min(0.92, (pt.y - 0.24) / 0.82)).toFixed(2));
    const angleDeg = Math.round((Math.atan2(pt.x, pt.z) * 180) / Math.PI);
    const presetMeta = CLICK_PLACE_MODES.find((m) => m.id === mode);
    const curCfg: TreeDecorConfig = { ...DEFAULT_TREE_DECOR_CONFIG, ...(valueRef.current ?? {}) };
    const existing = curCfg.customOrnaments ?? [];
    const nextOrn: CustomTreeOrnament = {
      id: `orn-${Date.now().toString(36)}-${existing.length}`,
      kind: mode,
      height,
      angleDeg,
      scale: 1,
      color: presetMeta?.defaultColor ?? '#f48fb1',
    };
    onChangeRef.current({ ...curCfg, customOrnaments: [...existing, nextOrn] });
  };

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (e.button !== 0) return;
    e.stopPropagation();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origLeft: winPos.left,
      origTop: winPos.top,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore in jsdom */
    }
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const maxW = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const maxH = typeof window !== 'undefined' ? window.innerHeight : 760;
    setWinPos({
      left: Math.max(8, Math.min(maxW - 180, drag.origLeft + (e.clientX - drag.startX))),
      top: Math.max(8, Math.min(maxH - 80, drag.origTop + (e.clientY - drag.startY))),
    });
  };

  const handleHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      /* ignore in jsdom */
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Tree Decorator Studio"
      data-deskpet-tree-studio="true"
      className="deskorb-interactive tauri-interactive pointer-events-auto fixed flex flex-col overflow-hidden rounded-2xl border border-[var(--sk-border)] bg-[var(--sk-surface)] text-xs text-[var(--sk-ink)] shadow-2xl"
      style={{
        left: winPos.left,
        top: winPos.top,
        width: 'min(780px, calc(100vw - 24px))',
        height: 'min(580px, calc(100vh - 24px))',
        zIndex: 210000,
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      <div
        data-tree-studio-drag-handle="true"
        className="flex cursor-move items-center justify-between border-b border-[var(--sk-border)] bg-[var(--sk-surface-raised)]/80 px-3 py-2 select-none"
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
      >
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[var(--sk-ink)]">
            {item?.displayName ?? 'Holiday Tree'} · 3D Decorator Studio
          </span>
          <span className="rounded bg-[var(--sk-surface)] px-1.5 py-0.5 text-[10px] text-[var(--sk-ink-soft)]">
            Live sync
          </span>
        </div>
        <button
          type="button"
          aria-label="Close Tree Studio"
          className="rounded-md px-2 py-0.5 text-sm font-semibold text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface)] hover:text-[var(--sk-ink)]"
          onClick={onClose}
        >
          ×
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        {/* Left: 360° Interactive 3D Viewport */}
        <div
          ref={viewportWrapRef}
          className="relative min-h-[260px] flex-1 basis-[58%] overflow-hidden border-b border-[var(--sk-border)] bg-[#161926] sm:border-r sm:border-b-0"
        >
          <canvas
            ref={canvasRef}
            className={`block h-full w-full touch-none outline-none ${placeKind !== 'off' && isDiy ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
            onPointerDown={handleCanvasPointerDown}
            onPointerUp={handleCanvasPointerUp}
            onContextMenu={(e) => e.preventDefault()}
          />

          <div className="pointer-events-auto absolute top-2 left-2 right-2 flex flex-wrap items-center justify-between gap-1">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-black/50 p-1 backdrop-blur-xs">
              {(Object.keys(CAMERA_PRESETS) as Array<keyof typeof CAMERA_PRESETS>).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="rounded px-2 py-0.5 text-[10px] font-medium text-white/90 hover:bg-white/20"
                  onClick={() => applyCameraPreset(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="rounded-lg bg-black/50 px-2 py-1 text-[10px] font-medium text-white/90 backdrop-blur-xs hover:bg-white/20"
                onClick={() => instanceRef.current?.triggerPetInteract(null, 1, false)}
              >
                Shake
              </button>
              <button
                type="button"
                className="rounded-lg bg-black/50 px-2 py-1 text-[10px] font-medium text-white/90 backdrop-blur-xs hover:bg-white/20"
                onClick={() => setDarkBg((v) => !v)}
              >
                {darkBg ? 'Light' : 'Dark'}
              </button>
            </div>
          </div>

          {isDiy ? (
            <div className="pointer-events-auto absolute bottom-8 left-2 right-2 flex flex-wrap items-center justify-center gap-1 rounded-lg bg-black/55 px-2 py-1 backdrop-blur-xs">
              <span className="mr-1 text-[10px] font-medium text-white/80">Click tree to place:</span>
              {CLICK_PLACE_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={placeKind === m.id}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                    placeKind === m.id
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-white/85 hover:bg-white/15'
                  }`}
                  onClick={() => setPlaceKind(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          ) : null}

          {webglUnavailable ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 text-center text-[11px] text-white/75">
              3D preview requires WebGL (controls on the right remain synced).
            </div>
          ) : null}

          <div className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/55 px-2.5 py-0.5 text-[10px] text-white/85 backdrop-blur-xs">
            Left-drag: Rotate 360° · Right-drag: Move · Scroll: Zoom
          </div>
        </div>

        {/* Right: Tree Decorator Controls */}
        <div className="flex min-h-0 flex-1 basis-[42%] flex-col overflow-y-auto p-2.5">
          <DeskPetTreeDecorPanel value={value} onChange={onChange} isDiy={isDiy} />
        </div>
      </div>
    </div>
  );
}
