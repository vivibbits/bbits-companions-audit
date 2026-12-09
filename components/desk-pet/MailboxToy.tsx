import React from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { bodyHitProps } from '../../lib/desktop/pet/bodyHitProfiles';
import { nearestWorkArea, type WorkAreaRect } from '../../lib/desktop/pet/perch';
import { fitMailboxToyPoint, idleMailboxToy, MAILBOX_TOY_SIZE, stepMailboxToy, type MailboxPhase, type MailboxToyPoint } from '../../lib/desktop/pet/mailboxToy';

export interface MailboxToyOptions {
  placed: boolean;
  status: 'empty' | 'new' | 'unavailable';
  demo?: boolean;
  open?: () => void;
}
export const MAILBOX_PLACED_KEY = 'lifequest.desktop-dev.mailbox.placed.v1';
const POSITION_KEY = 'lifequest.desktop-dev.mailbox.position.v1';
const SIZE = MAILBOX_TOY_SIZE;

function pointFor(raw: MailboxToyPoint | null, areas: readonly WorkAreaRect[]): MailboxToyPoint {
  const w = window.innerWidth, h = window.innerHeight;
  const x = raw?.x ?? Math.max(SIZE / 2, w - 210);
  const area = (areas.length ? nearestWorkArea(x, (raw?.y ?? h) - 1, areas) : null) ??
    { x: 0, y: 0, w, h: Math.max(1, h - 44) };
  return fitMailboxToyPoint({ x, y: raw?.y ?? area.y + area.h }, area);
}

export function useMailboxToyScene({ options, event, blocked, hasCarrier, areas, getDistances }: {
  options?: MailboxToyOptions;
  event: number | null;
  blocked: boolean;
  hasCarrier: boolean;
  areas: React.RefObject<WorkAreaRect[]>;
  getDistances: (point: MailboxToyPoint) => { nearToy: boolean; nearOrb: boolean };
}) {
  const [raw, setRaw] = React.useState<MailboxToyPoint | null>(null);
  const [point, setPoint] = React.useState<MailboxToyPoint | null>(null);
  const pointRef = React.useRef(point);
  const [dragging, setDragging] = React.useState(false);
  const [toy, setToy] = React.useState(idleMailboxToy);
  const placed = options?.placed === true, demo = options?.demo === true;
  const ready = options?.status !== 'unavailable', hasMail = options?.status === 'new';
  React.useEffect(() => {
    if (!placed || demo) return;
    try {
      const v = JSON.parse(localStorage.getItem(POSITION_KEY) ?? 'null');
      if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) setRaw({ x: v.x, y: v.y });
    } catch { /* denied or old local settings */ }
  }, [demo, placed]);
  React.useEffect(() => {
    if (!placed) return;
    const fit = () => {
      const next = pointFor(raw, areas.current ?? []);
      const old = pointRef.current;
      if (old?.x !== next.x || old?.y !== next.y) {
        pointRef.current = next;
        setPoint(next);
      }
    };
    fit();
    const t = window.setInterval(fit, 650);
    window.addEventListener('resize', fit);
    return () => { window.clearInterval(t); window.removeEventListener('resize', fit); };
  }, [areas, placed, raw]);
  const getDistancesRef = React.useRef(getDistances);
  getDistancesRef.current = getDistances;
  React.useEffect(() => {
    if (!placed) { setDragging(false); setToy({ ...idleMailboxToy, nonce: event }); return; }
    const step = () => {
      const p = pointRef.current;
      const distances = p ? getDistancesRef.current(p) : { nearToy: false, nearOrb: false };
      setToy(prev => stepMailboxToy(prev, {
        event, ready, hasMail, blocked: blocked || dragging || !p,
        canCarry: hasCarrier && !!p, ...distances,
      }, performance.now()));
    };
    step();
    const t = window.setInterval(step, 120);
    return () => window.clearInterval(t);
  }, [blocked, event, dragging, ready, hasMail, hasCarrier, placed]);
  return {
    toy, point, dragging, setDragging,
    place(p: MailboxToyPoint, save = false) {
      const next = pointFor(p, areas.current ?? []);
      pointRef.current = next;
      setPoint(next);
      setRaw(p);
      if (save && !demo) {
        try { localStorage.setItem(POSITION_KEY, JSON.stringify(p)); } catch { /* desk still moves */ }
      }
    },
  };
}

const clipFor: Record<MailboxPhase, [string, number, boolean]> = {
  empty: ['Idle', 0, true],
  unavailable: ['Idle', 0, true],
  arrival: ['Arrival', 2, false],
  waiting: ['Arrival', 4, true],
  opening: ['DoorOpen_Handoff', 4, false],
  carrying: ['DoorOpen_Handoff', 7, true],
  reset: ['Reset', 7, false],
};

function disposeModel(model: THREE.Object3D) {
  const materials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>();
  model.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m);
  });
  materials.forEach(m => { Object.values(m).forEach(v => { if (v instanceof THREE.Texture) textures.add(v); }); m.dispose(); });
  textures.forEach(t => t.dispose());
}

export function MailboxToy({ phase, status, point, demo, onOpen, onDrag, place }: {
  phase: MailboxPhase; status: MailboxToyOptions['status']; point: MailboxToyPoint; demo?: boolean;
  onOpen?: () => void; onDrag: (v: boolean) => void; place: (p: MailboxToyPoint, save?: boolean) => void;
}) {
  const cnv = React.useRef<HTMLCanvasElement>(null);
  const drag = React.useRef<{ id: number; start: MailboxToyPoint; pos: MailboxToyPoint; moved: boolean } | null>(null);
  const [inspecting, setInspecting] = React.useState(false);
  const toggleInspection = () => setInspecting(open => !open);
  const [asset, setAsset] = React.useState('loading');
  const frame = React.useRef<((phase: MailboxPhase, inspect: boolean, hasMail: boolean) => void) | undefined>(undefined);
  const visualPhase = inspecting ? 'waiting' : phase;
  const hasMail = status === 'new';
  const visual = React.useRef([visualPhase, inspecting, hasMail] as const);
  visual.current = [visualPhase, inspecting, hasMail];
  React.useEffect(() => {
    const canvas = cnv.current;
    if (!canvas) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); }
    catch { setAsset('fallback'); return; }
    renderer.setSize(SIZE, SIZE, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.42;
    const scene = new THREE.Scene(), rig = new THREE.Group();
    scene.add(rig, new THREE.HemisphereLight(0xfff1e4, 0xe3ddcd, 2.25));
    rig.rotation.y = -.20;
    const key = new THREE.DirectionalLight(0xffe6cc, 2.05);
    key.position.set(-3, 4, 4);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, .6);
    fill.position.set(2, 1, 3);
    scene.add(fill);
    const camera = new THREE.OrthographicCamera(-.62, .62, .62, -.62, .01, 30);
    camera.position.set(.24, 1.40, 4);
    camera.lookAt(0, .56, 0);
    let alive = true, model: THREE.Object3D | undefined, raf = 0;
    let mixer: THREE.AnimationMixer | undefined;
    new GLTFLoader().load('/api/desktop-dev/mailbox-model', gltf => {
      model = gltf.scene;
      if (!alive) { disposeModel(model); return; }
      rig.add(model);
      const envelope = model.getObjectByName('Envelope');
      const flag = model.getObjectByName('Flag_Pivot');
      mixer = new THREE.AnimationMixer(model);
      frame.current = (p, inspect, hasMail) => {
        cancelAnimationFrame(raf);
        const reduce = inspect && (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false);
        const [name, offset, still] = inspect ? ['DoorOpen_Handoff', reduce ? 7 : 4, reduce] as const : clipFor[p];
        const clip = THREE.AnimationClip.findByName(gltf.animations, name);
        if (!clip || !mixer) return;
        mixer.stopAllAction();
        const action = mixer.clipAction(clip).reset();
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
        action.play();
        const end = Math.max(0, clip.duration - .001);
        if (envelope) envelope.visible = hasMail && (inspect || (p !== 'carrying' && p !== 'reset'));
        const rate = inspect ? 8 : 1;
        const start = performance.now();
        const tick = (now: number) => {
          if (!alive || !mixer) return;
          const t = Math.min(end, offset + (still ? 0 : (now - start) * rate / 1000));
          // NLA export retains original absolute times (arrival 2–4s etc.).
          action.time = t;
          mixer.update(0);
          if (inspect) {
            if (flag && !hasMail) flag.rotation.set(Math.PI, 0, 0);
            // Inspection presents the letter face-up instead of edge-on like the pickup clip.
            if (envelope && hasMail) {
              const reveal = THREE.MathUtils.smoothstep(t, 4.6, 6.4);
              envelope.position.set(0, .105 * reveal, .20 * reveal);
              envelope.rotation.set(1.10 * reveal, 0, 0);
            }
          }
          renderer.render(scene, camera);
          if (!still && t < end) raf = requestAnimationFrame(tick);
        };
        tick(start);
      };
      frame.current(...visual.current);
      setAsset('ready');
    }, undefined, () => { if (alive) setAsset('fallback'); });
    return () => {
      alive = false;
      frame.current = undefined;
      cancelAnimationFrame(raf);
      mixer?.stopAllAction();
      if (model) disposeModel(model);
      renderer.dispose();
    };
  }, []);
  React.useEffect(() => { frame.current?.(...visual.current); }, [visualPhase, inspecting, hasMail]);
  const content = demo ? 'Sample mailbox' : 'Little Vivi Mailbox';
  const statusText = status === 'unavailable' ? 'Mail status unavailable' : status === 'new' ? 'New mail' : 'No new mail';
  const label = content + ': ' + statusText;
  return <div data-mailbox-toy data-mailbox-inspecting={inspecting} data-mailbox-phase={phase} data-mailbox-status={status} data-mailbox-model={asset} data-mailbox-fixture={demo ? '' : undefined}
    className="pointer-events-none absolute z-[28]" style={{ left: point.x - SIZE / 2, top: point.y - SIZE, width: SIZE, height: SIZE }}>
    <canvas ref={cnv} aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ width: SIZE, height: SIZE }} />
    {asset !== 'ready' && <svg aria-hidden="true" viewBox="0 0 148 148" className="absolute inset-0 h-full w-full">
      <path d="M40 121v-42a35 35 0 0 1 70 0v42z" fill="#eee3cc" stroke="#8e7969" strokeWidth="2" />
      <path d="M48 118V82a26 26 0 0 1 52 0v36z" fill={inspecting ? "#4b453d" : "#c6d1b5"} stroke="#9a9e87" strokeWidth="2" />
      <rect x="36" y="118" width="80" height="9" rx="4" fill="#8c5c40" />
      {inspecting ? <>
        {status === "new" && <g transform="rotate(-8 74 103)"><rect x="58" y="94" width="32" height="21" rx="2" fill="#fff2d7" stroke="#b68d71" /><path d="m59 95 15 11 15-11" fill="none" stroke="#b68d71" /><circle cx="74" cy="106" r="3" fill="#bc6378" /></g>}
        <path d="M45 117h58l7 13H38z" fill="#b4c3a1" stroke="#8e7969" strokeWidth="2" />
      </> : <circle cx="74" cy="101" r="4" fill="#c4944e"/>}
      {status === 'new' && <path d="M105 96V57h17l-5 7 5 6h-13v26z" fill="#c95f76" />}
    </svg>}
    <button type="button" title={label + (inspecting ? '. Click to close or drag to place.' : '. Click to look inside or drag to place.')} aria-label={label} aria-expanded={inspecting}
      className="deskorb-interactive tauri-interactive pointer-events-auto absolute touch-none cursor-grab border-0 bg-transparent active:cursor-grabbing"
      {...bodyHitProps('prop-mailbox', { inset: 0 })}
      onPointerDown={e => {
        if (e.button !== 0) return;
        e.stopPropagation();
        drag.current = { id: e.pointerId, moved: false, start: { x: e.clientX, y: e.clientY }, pos: point };
        e.currentTarget.setPointerCapture(e.pointerId);
        onDrag(true);
      }}
      onPointerMove={e => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.start.x, dy = e.clientY - d.start.y;
        if (!d.moved && Math.hypot(dx, dy) >= 5) d.moved = true;
        if (d.moved) place({ x: d.pos.x + dx, y: d.pos.y + dy });
      }}
      onPointerUp={e => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        e.stopPropagation(); drag.current = null;
        if (d.moved) place({ x: d.pos.x + e.clientX - d.start.x, y: d.pos.y + e.clientY - d.start.y }, true);
        else toggleInspection();
        onDrag(false);
      }}
      onPointerCancel={() => {
        if (drag.current?.moved) place(drag.current.pos);
        drag.current = null;
        onDrag(false);
      }}
      onClick={e => { if (e.detail === 0) toggleInspection(); }}
      onKeyDown={e => { if (e.key === 'Escape' && inspecting) { e.stopPropagation(); setInspecting(false); } }}
    />
    {inspecting && <div className="absolute inset-x-0 flex flex-col items-center" style={point.y - SIZE < 84 ? { top: '100%' } : { bottom: '100%' }}>
      <div className="whitespace-nowrap rounded-xl border border-[#a79176] bg-[#fff3dd] px-3 py-1.5 text-center text-xs font-semibold text-[#473a33] shadow-md">
        <span role="status">{statusText}</span>
        {onOpen && <button type="button" className="deskorb-interactive tauri-interactive pointer-events-auto ml-2 font-bold underline underline-offset-2" onClick={onOpen}>Open inbox</button>}
      </div>
    </div>}
  </div>;
}
