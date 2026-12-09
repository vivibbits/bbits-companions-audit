import React from 'react';
import type { DeskPetDebugSnapshot } from './DeskPetLayer';
import { createInitialPetState, petSeed, getCatDimensions, type PetBrainState, type PetBrainOutput, type PetPointerInput, type PetFxEvent } from '../../lib/desktop/pet/petBrain';
import { createPetRenderer, PET_CANVAS_ANCHOR, PET_CANVAS_H, PET_CANVAS_W, type PetRendererHandle } from '../../lib/desktop/pet/petRenderer';
import type { DeskPetEntry } from '../../lib/desktop/pet/settings';
import { flatFloorContactOffset } from '../../lib/desktop/pet/floorContact';
import type { WorkAreaRect } from '../../lib/desktop/pet/perch';
import { bodyHitProps, petBodyHitShape, updateBodyHitShape } from '../../lib/desktop/pet/bodyHitProfiles';

export interface PetActor {
  state: PetBrainState;
  output: PetBrainOutput | null;
  debug: DeskPetDebugSnapshot | null;
  renderer: PetRendererHandle | null;
  stage: HTMLDivElement | null;
  canvas: HTMLCanvasElement | null;
  hitbox: HTMLDivElement | null;
  pending: PetPointerInput[];
  down: { x: number; y: number } | null;
  longPress: number | null;
  pushFx: (events: readonly PetFxEvent[]) => void;
  groundPaintOffset: number;
}

export function createPetActor(id: string, first: boolean, position?: { x: number; y: number }): PetActor {
  return {
    state: createInitialPetState({ ...position, seed: first ? undefined : petSeed(id) }), output: null, debug: null,
    renderer: null, stage: null, canvas: null, hitbox: null, pending: [], down: null, longPress: null, pushFx: () => { }, groundPaintOffset: 0
  };
}

export function actorZ(actor: PetActor): number {
  return actor.state.mode === 'held' ? 100000 : 1000 + Math.round(actor.state.y) * 4;
}

export function paintPetActor(actor: PetActor, output: PetBrainOutput, scale: number, kind: DeskPetEntry['kind'],
  areas: readonly WorkAreaRect[] = []) {
  const groundOffset = flatFloorContactOffset(actor.state, output, areas, scale, kind);
  actor.groundPaintOffset = groundOffset;
  const w = Math.round(PET_CANVAS_W * scale);
  const h = Math.round(PET_CANVAS_H * scale);
  const z = actorZ(actor);
  if (actor.stage) {
    actor.stage.style.transform = `translate3d(${Math.round(output.x - PET_CANVAS_ANCHOR.x * scale)}px, ${Math.round(output.y - PET_CANVAS_ANCHOR.y * scale + groundOffset)}px, 0)`;
    actor.stage.style.width = `${w}px`;
    actor.stage.style.height = `${h}px`;
    actor.stage.style.zIndex = `${z}`;
    actor.stage.style.display = output.hidden ? 'none' : '';
  }
  if (actor.canvas) {
    actor.canvas.style.width = `${w}px`;
    actor.canvas.style.height = `${h}px`;
  }
  if (actor.hitbox) {
    const r = output.interactiveRect;
    const shape = petBodyHitShape(kind, output.clip, output.seated);
    updateBodyHitShape(actor.hitbox, shape);
    const shell = actor.hitbox.parentElement;
    if (shell) {
      shell.style.transform = `translate3d(${r.x}px, ${r.y + groundOffset}px, 0)`;
      shell.style.width = `${r.w}px`;
      shell.style.height = `${r.h}px`;
      shell.style.zIndex = `${z + 1}`;
      shell.style.display = output.hidden ? 'none' : '';

    }
    actor.hitbox.style.cursor = actor.state.mode === 'held' ? 'grabbing' : 'grab';
  }
}

interface FloatingFx {
  id: number;
  kind: PetFxEvent['kind'];
  x: number;
  y: number;
  dx: number;
}

/** Only hearts and sparkles are drawn (clean SVG). The old purr squiggle and puff emoji are dropped. */
const FX_VISIBLE: ReadonlySet<PetFxEvent['kind']> = new Set<PetFxEvent['kind']>(['heart', 'sparkle', 'flash']);

const HEART_PATH = 'M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.8 4.5 6.4 4.5c2 0 3.7 1.1 5.6 3.2 1.9-2.1 3.6-3.2 5.6-3.2 3.6 0 5.5 3.9 4 7.3C19.5 16.4 12 21 12 21z';
const SPARKLE_PATH = 'M12 2c.6 4.6 2.4 8.4 10 10-7.6 1.6-9.4 5.4-10 10-.6-4.6-2.4-8.4-10-10 7.6-1.6 9.4-5.4 10-10z';

const FxSprite: React.FC<{ kind: PetFxEvent['kind']; x: number; y: number; dx: number }> = ({ kind, x, y, dx }) => {
  const ref = React.useRef<HTMLSpanElement | null>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof el.animate !== 'function') return;
    const anim = el.animate(
      [
        { transform: 'translate3d(0,6px,0) scale(0.4)', opacity: 0 },
        { transform: 'translate3d(0,-6px,0) scale(1)', opacity: 1, offset: 0.25 },
        { transform: `translate3d(${dx}px,-34px,0) scale(0.9)`, opacity: 0 },
      ],
      { duration: kind === 'flash' ? 220 : 900, easing: 'ease-out', fill: 'forwards' },
    );
    return () => anim.cancel();
  }, [dx]);
  const isHeart = kind === 'heart';
  if (kind === 'flash') return <span ref={ref} data-pet-flash style={{ position: 'absolute', left: x - 70, top: y - 70,
    width: 140, height: 140, borderRadius: '50%', background: 'radial-gradient(circle, white 0%, #ffffffcc 15%, #ffffff00 70%)', pointerEvents: 'none' }} />;
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute left-0 top-0 select-none"
      style={{ transform: `translate3d(${Math.round(x)}px, ${Math.round(y - 26)}px, 0)` }}
    >
      <span ref={ref} style={{ display: 'block', opacity: 0 }}>
        <svg width={isHeart ? 16 : 13} height={isHeart ? 16 : 13} viewBox="0 0 24 24" fill="currentColor"
          style={{ color: isHeart ? 'var(--sk-accent)' : 'var(--sk-gold, var(--sk-accent))' }}>
          <path d={isHeart ? HEART_PATH : SPARKLE_PATH} />
        </svg>
      </span>
    </span>
  );
};


/** Each actor owns its GPU lifecycle and pointer queue; only the parent schedules frames. */
export function DeskPetActor({ actor, entry, label, scale, brightness, fitPetId, frame = false, carryingMail = false, workSignal, hidden, onMenu, onInteract, onSelectForOrder }: {
  actor: PetActor; entry: DeskPetEntry; label: string; scale: number; brightness: number;
  fitPetId?: string; frame?: boolean; carryingMail?: boolean; workSignal?: React.ReactNode; onSelectForOrder?: () => void; hidden: boolean; onInteract: () => void | boolean; onMenu: (id: string, x: number, y: number) => void;
}) {
  const [fxItems, setFxItems] = React.useState<FloatingFx[]>([]);
  const fxId = React.useRef(0);
  React.useEffect(() => {
    const timers = new Set<number>();
    actor.pushFx = (events) => {
      const created: FloatingFx[] = [];
      for (const event of events.filter((e) => FX_VISIBLE.has(e.kind))) {
        const count = Math.min(4, Math.max(1, event.count));
        for (let i = 0; i < count; i++) {
          created.push({
            id: ++fxId.current,
            kind: event.kind,
            x: event.x + (i - (count - 1) / 2) * 18,
            y: event.y - i * 6,
            dx: (i % 2 === 0 ? 1 : -1) * 10,
          });
        }
      }
      if (!created.length) return;
      setFxItems((prev) => [...prev.slice(-14), ...created]);
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        setFxItems((prev) => prev.filter((fx) => !created.some((item) => item.id === fx.id)));
      }, 900);
      timers.add(timer);
    };
    return () => { actor.pushFx = () => { }; timers.forEach(window.clearTimeout); };
  }, [actor]);
  React.useEffect(() => {
    if (!actor.canvas) return;
    const renderer = createPetRenderer(actor.canvas, entry.kind, fitPetId);
    actor.renderer = renderer;
    const resize = () => renderer.resize(window.devicePixelRatio || 1);
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      renderer.dispose();
      if (actor.renderer === renderer) actor.renderer = null;
    };
  }, [actor, entry.kind, fitPetId]);
  React.useEffect(() => { actor.renderer?.setBrightness(brightness); }, [actor, entry.kind, brightness]);
  const wearKey = Object.values(entry.wear ?? {}).join(',');
  const wearStylesKey = JSON.stringify(entry.wearStyles ?? {});
  React.useEffect(() => {
    void actor.renderer?.setWearables?.(wearKey ? wearKey.split(',') : [], entry.wearStyles);
  }, [actor, entry.kind, fitPetId, wearKey, wearStylesKey]);
  const suppressedTouchMenu = React.useRef(false);
  const selectionTap = React.useRef<{ pointerId: number; startedAt: number; moved: boolean } | null>(null);
  const clearLongPress = () => {
    if (actor.longPress !== null) window.clearTimeout(actor.longPress);
    actor.longPress = null;
  };
  React.useEffect(() => () => { if (actor.longPress !== null) window.clearTimeout(actor.longPress); }, [actor]);
  const enqueue = (phase: PetPointerInput['phase'], event: React.PointerEvent<HTMLDivElement>) => {
    actor.pending.push({ phase, x: event.clientX, y: event.clientY - actor.groundPaintOffset, time: actor.state.time + (phase === 'down' ? .001 : phase === 'move' ? .002 : .003) });
  };
  const dims = getCatDimensions(scale, entry.kind);
  const w = Math.round(PET_CANVAS_W * scale);
  const h = Math.round(PET_CANVAS_H * scale);
  return <>
    <div ref={(el) => { actor.stage = el; }} data-pet-stage={entry.id} className="pointer-events-none absolute left-0 top-0" style={{ width: w, height: h, outline: frame ? '1px solid #ffffff88' : undefined }}>
      <canvas key={entry.kind} ref={(el) => { actor.canvas = el; }} data-pet-id={entry.id} width={PET_CANVAS_W} height={PET_CANVAS_H} className="pointer-events-none block" style={{ width: w, height: h }} />
      {carryingMail && !hidden && <svg data-mail-delivery-envelope aria-hidden="true" viewBox="0 0 36 27"
        style={{ position:'absolute', left:'56%', top:'57%', width: Math.max(16,Math.round(28*scale)), pointerEvents:'none',
          filter:'drop-shadow(0 2px 2px #44302490)', transform:'rotate(-12deg)' }}>
        <rect x="2" y="3" width="32" height="22" rx="4" fill="#fff3d8" stroke="#7d4e44" strokeWidth="1.7"/>
        <path d="M4 5l14 12L32 5M4 22l9-8m19 8-9-8" fill="none" stroke="#b17967" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
        <circle cx="18" cy="16" r="2.9" fill="#cb6179"/>
      </svg>}
      {!hidden && workSignal}
      <div className="pet-load-status" aria-live="polite">
        <span className="pet-is-loading">Loading {label}…</span>
        <span className="pet-load-failed">Couldn’t load {label}</span>
      </div>
    </div>
    {!hidden ? <div data-pet-options-shell="" className="pointer-events-none absolute left-0 top-0"
      style={{ width: dims.hitW, height: dims.hitH }}>
    <div ref={(el) => { actor.hitbox = el; }} role="button" tabIndex={0}
      aria-label={`${label} desktop companion`} aria-haspopup="menu" data-pet-id={entry.id} data-deskpet-hitbox="true"
      className="deskorb-interactive tauri-interactive pointer-events-auto absolute inset-0 touch-none select-none"
      {...bodyHitProps(petBodyHitShape(entry.kind), { cursor: 'grab' })}
      onKeyDown={(event) => {
        if (event.repeat || event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault(); event.stopPropagation();
        const rect = event.currentTarget.getBoundingClientRect();
        onMenu(entry.id, rect.left + rect.width / 2, rect.top + rect.height / 2);
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        const wasDismissingMenu = onInteract() === true;
        selectionTap.current = onSelectForOrder && !wasDismissingMenu
          ? { pointerId: event.pointerId, startedAt: event.timeStamp, moved: false } : null;
        suppressedTouchMenu.current = event.pointerType === 'touch' && wasDismissingMenu;
        enqueue('down', event);
        actor.down = { x: event.clientX, y: event.clientY };
        if (event.pointerType === 'touch' && !wasDismissingMenu) {
          clearLongPress(); const { clientX, clientY } = event;
          actor.longPress = window.setTimeout(() => onMenu(entry.id, clientX, clientY), 550);
        }
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* synthetic events */ }
      }}
      onPointerMove={(event) => {
        if (actor.down && Math.hypot(event.clientX - actor.down.x, event.clientY - actor.down.y) > 6) {
          if (selectionTap.current) selectionTap.current.moved = true;
          if (Math.hypot(event.clientX - actor.down.x, event.clientY - actor.down.y) > 10) clearLongPress();
        }
        if ((event.buttons & 1) === 0 && !actor.down) return;
        enqueue('move', event);
      }}
      onPointerUp={(event) => {
        const tap = selectionTap.current;
        selectionTap.current = null;
        if (tap && tap.pointerId === event.pointerId && !tap.moved && event.timeStamp - tap.startedAt < 330 &&
          actor.down && Math.hypot(event.clientX - actor.down.x, event.clientY - actor.down.y) <= 6 && actor.state.mode !== 'held') {
          onSelectForOrder?.();
        }
        clearLongPress(); actor.down = null; enqueue('up', event);
        try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* synthetic events */ }
      }}
      onPointerCancel={(event) => { selectionTap.current = null; clearLongPress(); actor.down = null; enqueue('up', event); }}
      onContextMenu={(event) => {
        event.preventDefault(); event.stopPropagation(); selectionTap.current = null; clearLongPress();
        if (suppressedTouchMenu.current) { suppressedTouchMenu.current = false; return; }
        onMenu(entry.id, event.clientX, event.clientY);
      }}
    />
    </div> : null}
    <div style={{ position: 'absolute', inset: 0, zIndex: actorZ(actor) + 2, pointerEvents: 'none' }}>
      {fxItems.map((fx) => <FxSprite key={fx.id} {...fx} />)}
    </div>
  </>;
}
