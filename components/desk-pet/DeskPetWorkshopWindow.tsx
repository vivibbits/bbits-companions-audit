import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { WorkAreaRect } from '../../lib/desktop/pet/perch';
import { getAvailablePetItems, canWearPetItem, isCustomizableWearId, type PetItem, type WearSlot } from '../../lib/desktop/pet/petItems';
import { getAvailablePetKinds, getCreatorPet, getPetKind, type PetKind } from '../../lib/desktop/pet/petKinds';
import { creatorAnimationAliases, fitCreatorPetModel } from '../../lib/desktop/pet/creatorPetModel';
import { createWearableAttachments } from '../../lib/desktop/pet/petWearables';
import type { PetWear, WearStyle } from '../../lib/desktop/pet/settings';
import { DeskPetWearFitPanel } from './DeskPetWearFitPanel';
import { DeskPetWearStyleControls } from './DeskPetWearStyleControls';

type StudioPose = string;

const CAMERA_PRESETS = {
  Front: { pos: [0, 0.55, 2.1] as const, target: [0, 0.42, 0] as const },
  Side: { pos: [2.1, 0.55, 0] as const, target: [0, 0.42, 0] as const },
  Back: { pos: [0, 0.55, -2.1] as const, target: [0, 0.42, 0] as const },
  Top: { pos: [0, 2.35, 0.25] as const, target: [0, 0.42, 0] as const },
  Reset: { pos: [0.35, 0.72, 2.05] as const, target: [0, 0.42, 0] as const },
};

const POSES: readonly { id: StudioPose; label: string }[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk' },
  { id: 'sit', label: 'Sit' },
  { id: 'sleep', label: 'Sleep' },
];

function animationLabel(clip: string): string {
  if (clip === 'sit_enter') return 'Sit down';
  if (clip === 'walk_beautiful') return 'Walk (Beautiful)';
  return clip.replace(/_/g, ' ').replace(/\b[a-z]/g, s => s.toUpperCase());
}

function disposeObjectTree(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !geometries.has(mesh.geometry)) {
      geometries.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const matOrList = mesh.material;
    if (!matOrList) return;
    const mats = Array.isArray(matOrList) ? matOrList : [matOrList];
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

function initialWindowPosition(workAreas: readonly WorkAreaRect[]): { left: number; top: number } {
  const wa = workAreas[0] ?? {
    x: 0,
    y: 0,
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 760,
  };
  const winW = Math.min(760, Math.max(320, wa.w - 24));
  const winH = Math.min(540, Math.max(320, wa.h - 24));
  return {
    left: Math.max(12, Math.round(wa.x + (wa.w - winW) / 2)),
    top: Math.max(12, Math.round(wa.y + (wa.h - winH) / 2)),
  };
}

export interface DeskPetWorkshopWindowProps {
  initialKind: PetKind;
  scopedPetLabel?: string;
  scopedPetId?: string;
  initialItemId?: string | null;
  initialWear?: PetWear;
  wearStyles?: Partial<Record<WearSlot, WearStyle>>;
  wearStylesByKind?: Partial<Record<PetKind, Partial<Record<WearSlot, WearStyle>>>>;
  workAreas: readonly WorkAreaRect[];
  onEquipToLivePet?: (kind: PetKind, item: PetItem) => void;
  onUpdateWearStyle?: (kind: PetKind, slot: WearSlot, patch: Partial<WearStyle> | null) => void;
  onClose: () => void;
}

export function DeskPetWorkshopWindow({
  initialKind,
  scopedPetLabel,
  scopedPetId,
  initialItemId,
  initialWear,
  wearStyles,
  wearStylesByKind,
  workAreas,
  onEquipToLivePet,
  onUpdateWearStyle,
  onClose,
}: DeskPetWorkshopWindowProps) {
  const [selectedKind, setSelectedKind] = React.useState<PetKind>(initialKind);
  const wearItems = React.useMemo(
    () => getAvailablePetItems().filter((item) => item.group === 'wear' && canWearPetItem(selectedKind, item.id)),
    [selectedKind],
  );
  const [selectedItemId, setSelectedItemId] = React.useState<string>(() => {
    if (initialItemId && wearItems.some((item) => item.id === initialItemId)) return initialItemId;
    return wearItems[0]?.id ?? 'workshop-santa_hat';
  });
  const [pose, setPose] = React.useState<StudioPose>('idle');
  const [unityPoses, setUnityPoses] = React.useState<readonly string[]>([]);
  const showUnityPoses = getCreatorPet(selectedKind)?.unityAnimationPreview === true;
  const [paused, setPaused] = React.useState(false);
  const [darkBg, setDarkBg] = React.useState(true);
  const [webglUnavailable, setWebglUnavailable] = React.useState(false);
  const [equippedNotice, setEquippedNotice] = React.useState(false);
  const [winPos, setWinPos] = React.useState<{ left: number; top: number }>(() =>
    initialWindowPosition(workAreas),
  );

  const selectedItem = React.useMemo(
    () => wearItems.find((item) => item.id === selectedItemId) ?? wearItems[0]!,
    [wearItems, selectedItemId],
  );

  const dragRef = React.useRef<{ startX: number; startY: number; origLeft: number; origTop: number } | null>(null);
  const viewportWrapRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  const sceneRef = React.useRef<THREE.Scene | null>(null);
  const cameraRef = React.useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = React.useRef<OrbitControls | null>(null);
  const rendererRef = React.useRef<THREE.WebGLRenderer | null>(null);
  const mixerRef = React.useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = React.useRef<Map<string, THREE.AnimationAction>>(new Map());
  const activeActionRef = React.useRef<THREE.AnimationAction | null>(null);
  const wearablesRef = React.useRef<ReturnType<typeof createWearableAttachments> | null>(null);
  const petRootRef = React.useRef<THREE.Object3D | null>(null);

  const activeWearStyles = wearStylesByKind?.[selectedKind] ?? wearStyles;
  const poseRef = React.useRef<StudioPose>(pose);
  poseRef.current = pose;
  const pausedRef = React.useRef<boolean>(paused);
  pausedRef.current = paused;
  const selectedItemRef = React.useRef<PetItem>(selectedItem);
  selectedItemRef.current = selectedItem;
  const initialWearRef = React.useRef(initialWear);
  initialWearRef.current = initialWear;
  const wearStylesRef = React.useRef(activeWearStyles);
  wearStylesRef.current = activeWearStyles;

  const syncWearables = React.useCallback(() => {
    const attachmentCtrl = wearablesRef.current;
    if (!attachmentCtrl || !petRootRef.current) return;
    const activeItem = selectedItemRef.current;
    const extraIds = Object.entries(initialWearRef.current ?? {})
      .filter(([slot, id]) => Boolean(id) && slot !== activeItem.behaviour)
      .map(([, id]) => id as string);
    void attachmentCtrl.set([activeItem.id, ...extraIds], wearStylesRef.current);
  }, []);

  const applyPoseClip = React.useCallback((nextPose: StudioPose) => {
    const mixer = mixerRef.current;
    const actions = actionsRef.current;
    if (!mixer || actions.size === 0) return;
    const nextAction = actions.get(nextPose) ?? actions.get('idle');
    if (!nextAction || activeActionRef.current === nextAction) return;
    nextAction.reset();
    nextAction.setLoop(THREE.LoopRepeat, Infinity);
    nextAction.play();
    if (activeActionRef.current) {
      activeActionRef.current.crossFadeTo(nextAction, 0.2, true);
    }
    activeActionRef.current = nextAction;
  }, []);

  const applyCameraPreset = React.useCallback((preset: keyof typeof CAMERA_PRESETS) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const { pos, target } = CAMERA_PRESETS[preset];
    cam.position.set(pos[0], pos[1], pos[2]);
    ctrl.target.set(target[0], target[1], target[2]);
    ctrl.update();
  }, []);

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
      scene.background = new THREE.Color(darkBg ? '#1c1f2b' : '#f1eff8');
    }
  }, [darkBg]);

  React.useEffect(() => {
    applyPoseClip(pose);
  }, [pose, applyPoseClip]);

  React.useEffect(() => {
    syncWearables();
  }, [selectedItem.id, activeWearStyles, syncWearables]);

  // Initialize Three.js Studio Viewport and reload when selectedKind changes
  React.useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = viewportWrapRef.current;
    if (!canvas || !wrap) return;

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

    const w0 = Math.max(240, wrap.clientWidth || 440);
    const h0 = Math.max(240, wrap.clientHeight || 420);
    renderer.setPixelRatio(Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 1.75));
    renderer.setSize(w0, h0, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(darkBg ? '#1c1f2b' : '#f1eff8');
    setUnityPoses([]);
    sceneRef.current = scene;

    // Match live pet renderer lighting + crisp studio floor grid
    scene.add(new THREE.HemisphereLight(0xffffff, 0xece6f2, 2.5));
    const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.8);
    keyLight.position.set(1.8, 3.2, 2.6);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.9);
    fillLight.position.set(-0.6, 0.9, 3.0);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight(0xf28bc0, 0.4);
    rimLight.position.set(-2.0, 1.6, -1.8);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(2.4, 12, 0x5b617a, 0x35394b);
    grid.position.y = 0.001;
    scene.add(grid);

    const camera = new THREE.PerspectiveCamera(32, w0 / h0, 0.05, 30);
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
    controls.minDistance = 0.55;
    controls.maxDistance = 4.5;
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

    const wearables = createWearableAttachments(selectedKind, () => petRootRef.current, () => {}, scopedPetId);
    wearablesRef.current = wearables;

    const petInfo = getPetKind(selectedKind);
    const creator = getCreatorPet(selectedKind);
    const loader = new GLTFLoader();
    let loadedScene: THREE.Group | null = null;
    let rafId = 0;
    let lastMs = performance.now();

    loader.load(
      petInfo.glbUrl,
      (gltf) => {
        if (disposed) {
          disposeObjectTree(gltf.scene);
          return;
        }
        loadedScene = gltf.scene;
        petRootRef.current = loadedScene;
        scene.add(creator ? fitCreatorPetModel(loadedScene, creator.desktopFit) : loadedScene);

        const mixer = new THREE.AnimationMixer(loadedScene);
        mixerRef.current = mixer;
        actionsRef.current.clear();
        activeActionRef.current = null;
        for (const clip of gltf.animations) {
          actionsRef.current.set(clip.name, mixer.clipAction(clip));
        }
        if (creator) {
          for (const [destination, name] of creatorAnimationAliases(creator.actions, gltf.animations)) {
            const action = actionsRef.current.get(name);
            if (action) actionsRef.current.set(destination, action);
          }
        }
        if (creator?.unityAnimationPreview) setUnityPoses(gltf.animations.map(clip => clip.name));
        applyPoseClip(poseRef.current);
        syncWearables();
      },
      undefined,
      () => {
        // Ignore offline/jsdom load failures cleanly
      },
    );

    const resizeToContainer = () => {
      if (disposed || !renderer || !wrap) return;
      const w = Math.max(240, wrap.clientWidth || 440);
      const h = Math.max(240, wrap.clientHeight || 420);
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
      const dt = Math.min(0.05, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      mixerRef.current?.update(pausedRef.current ? 0 : dt);
      controls.update();
      renderer!.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      resizeObs?.disconnect();
      wearables.dispose();
      wearablesRef.current = null;
      if (mixerRef.current) {
        mixerRef.current.stopAllAction();
        if (loadedScene) mixerRef.current.uncacheRoot(loadedScene);
        mixerRef.current = null;
      }
      actionsRef.current.clear();
      activeActionRef.current = null;
      petRootRef.current = null;
      if (loadedScene) {
        scene.remove(loadedScene);
        disposeObjectTree(loadedScene);
      }
      scene.remove(grid);
      grid.geometry.dispose();
      (grid.material as THREE.Material).dispose();
      controls.dispose();
      controlsRef.current = null;
      cameraRef.current = null;
      sceneRef.current = null;
      renderer.dispose();
      rendererRef.current = null;
    };
    // `darkBg` is synchronized in its own effect without tearing down the WebGL context
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKind, scopedPetId]);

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
    const nextLeft = Math.max(8, Math.min(maxW - 180, drag.origLeft + (e.clientX - drag.startX)));
    const nextTop = Math.max(8, Math.min(maxH - 80, drag.origTop + (e.clientY - drag.startY)));
    setWinPos({ left: nextLeft, top: nextTop });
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
      aria-label="Wear Fit Workshop Studio"
      data-deskpet-workshop-window="true"
      className="deskorb-interactive tauri-interactive pointer-events-auto fixed flex flex-col overflow-hidden rounded-2xl border border-[var(--sk-border)] bg-[var(--sk-surface)] text-xs text-[var(--sk-ink)] shadow-2xl"
      style={{
        left: winPos.left,
        top: winPos.top,
        width: 'min(760px, calc(100vw - 24px))',
        height: 'min(540px, calc(100vh - 24px))',
        zIndex: 210000,
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      {/* Draggable header */}
      <div
        data-workshop-drag-handle="true"
        className="flex cursor-move items-center justify-between border-b border-[var(--sk-border)] bg-[var(--sk-surface-raised)]/80 px-3 py-2 select-none"
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
      >
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[var(--sk-ink)]">Workshop Studio · Character & Fit Preview</span>
          <span className="rounded bg-[var(--sk-surface)] px-1.5 py-0.5 text-[10px] text-[var(--sk-ink-soft)]">
            Live sync
          </span>
        </div>
        <button
          type="button"
          aria-label="Close Workshop Studio"
          className="rounded-md px-2 py-0.5 text-sm font-semibold text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface)] hover:text-[var(--sk-ink)]"
          onClick={onClose}
        >
          ×
        </button>
      </div>

      {/* Main split body */}
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        {/* Left: Interactive 3D Viewport (~62%) */}
        <div
          ref={viewportWrapRef}
          data-workshop-viewport="true"
          className="relative min-h-[240px] flex-1 basis-[62%] overflow-hidden border-b border-[var(--sk-border)] bg-[#1c1f2b] sm:border-r sm:border-b-0"
        >
          <canvas
            ref={canvasRef}
            className="block h-full w-full touch-none outline-none"
            onContextMenu={(e) => e.preventDefault()}
          />

          {/* Top camera preset toolbar */}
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
            <button
              type="button"
              className="rounded-lg bg-black/50 px-2 py-1 text-[10px] font-medium text-white/90 backdrop-blur-xs hover:bg-white/20"
              onClick={() => setDarkBg((v) => !v)}
            >
              {darkBg ? 'Light' : 'Dark'}
            </button>
          </div>

          {webglUnavailable ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 text-center text-[11px] text-white/75">
              3D preview requires WebGL (controls below remain synced).
            </div>
          ) : null}

          {/* Bottom orbit legend */}
          <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/55 px-2.5 py-0.5 text-[10px] text-white/85 backdrop-blur-xs">
            Left-drag: Rotate · Right-drag: Move · Scroll: Zoom
          </div>
        </div>

        {/* Right: Character, Cosmetic, Pose & Fit Sliders (~38%) */}
        <div className="flex min-h-0 flex-1 basis-[38%] flex-col gap-2 overflow-y-auto p-2.5">
          {/* Character switcher */}
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--sk-ink-soft)]">
              Character
            </div>
            {scopedPetLabel ? <div className="text-[11px] font-semibold text-[var(--sk-ink)]">{scopedPetLabel}</div> : <div className="flex flex-wrap gap-1">
              {getAvailablePetKinds().map((kind) => {
                const active = selectedKind === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={active}
                    className={`flex-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-[var(--sk-accent)] bg-[var(--sk-accent)] text-white'
                        : 'border-[var(--sk-border)] bg-[var(--sk-surface-raised)]/60 text-[var(--sk-ink)] hover:bg-[var(--sk-surface-raised)]'
                    }`}
                    onClick={() => { setPose('idle'); setSelectedKind(kind); }}
                  >
                    {getPetKind(kind).label}
                  </button>
                );
              })}
            </div>}
          </div>

          {/* Cosmetic picker + live equip */}
          <div>
            <div className="mb-1 flex items-center justify-between gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--sk-ink-soft)]">
                Cosmetic
              </span>
              {onEquipToLivePet ? (
                <button
                  type="button"
                  className="text-[10px] font-semibold text-[var(--sk-accent)] hover:underline"
                  onClick={() => {
                    onEquipToLivePet(selectedKind, selectedItem);
                    setEquippedNotice(true);
                    window.setTimeout(() => setEquippedNotice(false), 1500);
                  }}
                >
                  {equippedNotice ? 'Equipped!' : 'Equip on live pet'}
                </button>
              ) : null}
            </div>
            <select
              aria-label="Preview cosmetic"
              className="w-full rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface-raised)]/60 px-2 py-1 text-[11px] text-[var(--sk-ink)]"
              value={selectedItem.id}
              onChange={(e) => setSelectedItemId(e.target.value)}
            >
              {wearItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.displayName} ({item.behaviour})
                </option>
              ))}
            </select>
          </div>

          {/* Pose & playback bar */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--sk-ink-soft)]">
                Pose
              </span>
              <button
                type="button"
                aria-pressed={paused}
                className="rounded border border-[var(--sk-border)] bg-[var(--sk-surface-raised)]/60 px-1.5 py-0.5 text-[10px] font-medium hover:bg-[var(--sk-surface-raised)]"
                onClick={() => setPaused((p) => !p)}
              >
                {paused ? 'Play' : 'Pause'}
              </button>
            </div>
            {showUnityPoses ? (
              <select
                aria-label="Unity animation"
                value={unityPoses.includes(pose) ? pose : ''}
                disabled={unityPoses.length === 0}
                onChange={(e) => setPose(e.target.value)}
                className="w-full rounded-md border border-[var(--sk-border)] bg-[var(--sk-surface-raised)] px-2 py-1 text-xs text-[var(--sk-ink)]"
              >
                {unityPoses.length === 0 ? <option value="">{webglUnavailable ? 'Preview unavailable' : 'Loading animations…'}</option> : null}
                {unityPoses.map((clip) => <option key={clip} value={clip}>
                  {clip === 'walk' && unityPoses.includes('walk_beautiful') ? 'Walk (Cheerful)' : animationLabel(clip)}
                </option>)}
              </select>
            ) : <div className="grid grid-cols-4 gap-1">
              {POSES.map((p) => {
                const active = pose === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    className={`rounded-md border py-1 text-[10px] font-medium transition-colors ${
                      active
                        ? 'border-[var(--sk-accent)] bg-[var(--sk-accent)] text-white'
                        : 'border-[var(--sk-border)] bg-[var(--sk-surface-raised)]/60 text-[var(--sk-ink)] hover:bg-[var(--sk-surface-raised)]'
                    }`}
                    onClick={() => setPose(p.id)}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>}
          </div>

          {/* Pattern, color & custom text controls (for customizable scarf & hats) */}
          {isCustomizableWearId(selectedItem.id) && onUpdateWearStyle ? (
            <div className="-mx-1.5">
              <DeskPetWearStyleControls
                key={`${selectedKind}:${selectedItem.id}`}
                item={selectedItem}
                wearStyle={activeWearStyles?.[selectedItem.behaviour as WearSlot]}
                onChange={(patch) => onUpdateWearStyle(selectedKind, selectedItem.behaviour as WearSlot, patch)}
              />
            </div>
          ) : null}

          {/* Live Fit Workshop sliders */}
          <div className="-mx-1.5">
            <DeskPetWearFitPanel
              kind={selectedKind}
              petId={scopedPetId}
              petLabel={scopedPetLabel ?? getPetKind(selectedKind).label}
              item={selectedItem}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
