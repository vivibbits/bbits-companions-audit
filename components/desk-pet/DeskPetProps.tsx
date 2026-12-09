import React from 'react';
import { baseItemId, DEV_TASK_DESK_ID, getPetItem, isBoomboxPropId, isBoxPropId, isCartPropId, isConePropId, isKeycapPropId, isUsageBloomPropId, ITEM_PX_PER_UNIT, loadItemsManifest, type PropBehaviour } from '../../lib/desktop/pet/petItems';
import { DEFAULT_KEYCAP_SOUND_PROFILE, playKeycapSound } from '../../lib/desktop/pet/keycapAudio';
import {
  canMovePlacedProp, dropProp, findStackTarget, tooSmallStackTarget, getPropDimensions, knockOffProp, nudgeStackedProp, layoutProps, liftProp, propSurfaceRect, propToySurfaces,
  settleProps, toPetPropInputs, type PetPropInput,
} from '../../lib/desktop/pet/placedProps';
import { fallbackPropSnapshot, loadPropSnapshot, propSnapshotKey, type PropModelStatus, type PropSnapshot } from '../../lib/desktop/pet/propSnapshots';
import { clampDeskPetScale, clampObjectSize, type PlacedProp } from '../../lib/desktop/pet/settings';
import { monitorAt, nearestWorkArea, type Surface, type WorkAreaRect } from '../../lib/desktop/pet/perch';
import type { PropFxKind } from '../../lib/desktop/pet/petBrain';
import { actorZ, type PetActor } from './DeskPetActor';
import { WorkshopPropCanvas, type PropFxSignal, type WorkshopPropCanvasHandle } from './WorkshopLiveCanvas';
import { bodyHitProps, propBodyHitShape } from '../../lib/desktop/pet/bodyHitProfiles';

export interface PropsStageHandle {
  inputs(areas: readonly WorkAreaRect[], scale: number): PetPropInput[];
  toggleBoxLid(id: string): boolean;
  /** Flat tops of placed items for toys (empty array when none). */
  surfaces(scale: number): Surface[];
  paint(actors: Iterable<PetActor>, scale: number): void;
}

/** How long a knocked-off item tumbles before it becomes a floor item. */
export const KNOCK_TUMBLE_MS = 400;
const BOX_ACTION_SIZE = 36;
const BOX_ACTION_GAP = 4;

function boxActionLeft(left: number, hitLeft: number, hitW: number, area: WorkAreaRect): number {
  const right = left + hitLeft + hitW + BOX_ACTION_GAP;
  const preferred = right + BOX_ACTION_SIZE <= area.x + area.w
    ? right : left + hitLeft - BOX_ACTION_GAP - BOX_ACTION_SIZE;
  return Math.max(area.x, Math.min(area.x + area.w - BOX_ACTION_SIZE, preferred)) - left;
}

const TARGET_GLOW = 'drop-shadow(0 0 5px rgba(255, 236, 150, 0.95)) drop-shadow(0 0 12px rgba(255, 214, 120, 0.7))';

/** `actor` stands on (or above) the upper half of `prop`'s height: up on its top, not inside it. */
function petOnTopOf(actor: PetActor, prop: PlacedProp, scale: number): boolean {
  const o = actor.output;
  const top = propSurfaceRect(prop, scale);
  if (!o || !top) return false;
  return o.y < prop.y - (prop.y - top.y) / 2;
}

/** A pet is up on `support`'s top (perched/napping there, not inside a tunnel under it): drops onto it are refused. */
export function petIsOnSupport(actors: Iterable<PetActor>, support: PlacedProp, scale: number): boolean {
  const top = propSurfaceRect(support, scale);
  if (!top) return false;
  for (const a of Array.from(actors)) {
    const o = a.output;
    if (!o || o.hidden || (o.inPropId !== support.id && o.bedId !== support.id)) continue;
    if (o.y < support.y - (support.y - top.y) / 2) return true;
  }
  return false;
}

/** Runs a short Web Animations API reaction directly on a prop image (zero React state). */
export function animatePropImage(
  img: HTMLElement | null | undefined,
  behaviour: PropBehaviour | undefined,
  kind: PropFxKind,
  /** 'squash' only: 1 = the I4 hop; a pet dropped from higher squashes it harder (BRIEF-I5 s7, up to 1.8). */
  strength = 1,
): void {
  if (!img || typeof img.animate !== 'function') return;
  img.style.transformOrigin = '50% 100%';
  if (kind === 'squash') {
    const k = Math.min(1.8, Math.max(0.5, strength));
    const r = (v: number) => Math.round(v * 1000) / 1000;
    img.animate(
      [
        { transform: 'scaleX(1) scaleY(1)' },
        { transform: `scaleX(${r(1 + 0.06 * k)}) scaleY(${r(1 - 0.1 * k)})`, offset: 0.25 },
        { transform: `scaleX(${r(1 - 0.02 * k)}) scaleY(${r(1 + 0.02 * k)})`, offset: 0.65 },
        { transform: 'scaleX(1) scaleY(1)' },
      ],
      { duration: Math.round(250 + 60 * (k - 1)), easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  } else if (kind === 'wobble') {
    if (behaviour === 'tunnel') {
      img.animate(
        [
          { transform: 'rotate(0deg) scaleX(1)' },
          { transform: 'rotate(2deg) scaleX(1.025)' },
          { transform: 'rotate(-2deg) scaleX(0.985)' },
          { transform: 'rotate(1deg) scaleX(1.01)' },
          { transform: 'rotate(0deg) scaleX(1)' },
        ],
        { duration: 340, easing: 'ease-in-out' },
      );
    } else {
      // Star rosette: damped ±12° wobble from base.
      img.animate(
        [
          { transform: 'rotate(0deg)' },
          { transform: 'rotate(12deg)', offset: 0.16 },
          { transform: 'rotate(-10deg)', offset: 0.36 },
          { transform: 'rotate(6deg)', offset: 0.58 },
          { transform: 'rotate(-3deg)', offset: 0.78 },
          { transform: 'rotate(0deg)' },
        ],
        { duration: 600, easing: 'ease-out' },
      );
    }
  } else if (kind === 'jiggle') {
    img.animate(
      [
        { transform: 'translateX(0px)' },
        { transform: 'translateX(-2px)' },
        { transform: 'translateX(2px)' },
        { transform: 'translateX(-2px)' },
        { transform: 'translateX(1px)' },
        { transform: 'translateX(0px)' },
      ],
      { duration: 240, easing: 'ease-in-out' },
    );
  } else if (kind === 'flash') {
    img.animate(
      [
        { transform: 'translateX(0px) scale(1)', filter: 'brightness(1)' },
        { transform: 'translateX(-2px) scale(1.03)', filter: 'brightness(1.6)', offset: 0.2 },
        { transform: 'translateX(2px) scale(0.99)', filter: 'brightness(1.2)', offset: 0.5 },
        { transform: 'translateX(-1px) scale(1)', filter: 'brightness(1)', offset: 0.78 },
        { transform: 'translateX(0px) scale(1)', filter: 'brightness(1)' },
      ],
      { duration: 260, easing: 'ease-out' },
    );
  }
}

/** Uses ordinary tauri-interactive DOM rects, picked up by the existing diffed path. No native calls. */
export const DeskPetProps = React.forwardRef<PropsStageHandle, {
  placed: readonly PlacedProp[]; scale: number; hidden: boolean;
  fineYaw?: { id: string; rotation: number } | null;
  save: (props: PlacedProp[], changedBoxLids?: readonly string[]) => void;
  onDragging: (dragging: boolean) => void;
  onCamera: (prop: PlacedProp) => void;
  onPlay?: (prop: PlacedProp) => void;
  ordering?: boolean;
  orderLabel?: (id: string) => string | undefined;
  onOrder?: (prop: PlacedProp, x: number, y: number) => boolean;
  /** Right-click on an item: open its own menu (size, put away). */
  onMenu?: (id: string, x: number, y: number, rect?: DOMRect) => void;
  /** Live sound volume for mechanical/magnetic keycap clicks (0 when muted/focus). */
  soundVolume?: number;
  /** Fired when a moving shopping cart crashes into a traffic cone. */
  onCartCrash?: (info: { cartId: string; dir: -1 | 1; hard: boolean }) => void;
  /** Shared desktop background music state & radio controls for Retro Boombox. */
  musicPlaying?: boolean;
  onUsageBloomOpen?: (display: NonNullable<ReturnType<WorkshopPropCanvasHandle['usageBloomDisplay']>>, id: string) => void;
  onBoomboxOpen?: (id: string, anchor: DOMRect) => void;
  onBoomboxAction?: (action: 'toggle' | 'stop' | 'prev' | 'next') => void;
}>(({ placed, scale, hidden, fineYaw, save, onDragging, onCamera, onPlay, ordering, orderLabel, onOrder, onMenu, soundVolume = 0.75, onCartCrash, musicPlaying = false, onBoomboxOpen, onBoomboxAction, onUsageBloomOpen }, ref) => {
  const fineYawRef = React.useRef(fineYaw);
  fineYawRef.current = fineYaw;
  const [yawReady, setYawReady] = React.useState(false);
  const [yawFrontCanvas, setYawFrontCanvas] = React.useState<HTMLCanvasElement | null>(null);
  const positions = React.useRef<PlacedProp[]>([...placed]);
  const areas = React.useRef<readonly WorkAreaRect[]>([]);
  const drag = React.useRef<{ id: string; offX: number; offY: number; x: number; y: number; prevX: number; prevT: number; vx: number; moved: boolean } | null>(null);
  const cartVel = React.useRef<Record<string, number>>({});
  const coneVel = React.useRef<Record<string, { vx: number; vy: number }>>({});
  const coneBumpCooldown = React.useRef<Record<string, number>>({});
  const lastInputMs = React.useRef<number>(0);
  const back = React.useRef<Record<string, HTMLDivElement | null>>({});
  const front = React.useRef<Record<string, HTMLDivElement | null>>({});
  const boxActions = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const backImg = React.useRef<Record<string, HTMLImageElement | null>>({});
  const frontImg = React.useRef<Record<string, HTMLImageElement | null>>({});
  const lastFxSeq = React.useRef(new WeakMap<PetActor, number>());
  const lastActors = React.useRef<PetActor[]>([]);
  const glowing = React.useRef<string | null>(null);
  const knocking = React.useRef(new Set<string>());
  const knockAfter = React.useRef<Record<string, number>>({});
  const [dropHint, setDropHint] = React.useState<{ x: number; y: number; text: string } | null>(null);
  const tipTimeout = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(tipTimeout.current), []);
  const boxTrapStart = React.useRef<Record<string, number>>({});
  const boxTrapLastRattle = React.useRef<Record<string, number>>({});
  const [snaps, setSnaps] = React.useState<Record<string, PropSnapshot>>({});
  const [retryModel, setRetryModel] = React.useState<Record<string, number>>({});
  const [workshopStatus, setWorkshopStatus] = React.useState<Record<string, PropModelStatus>>({});
  const [fxSignals, setFxSignals] = React.useState<Record<string, PropFxSignal>>({});
  const [occupiedKey, setOccupiedKey] = React.useState('');
  const propHandles = React.useRef<Record<string, WorkshopPropCanvasHandle | null>>({});
  const frontHandles = React.useRef<Record<string, WorkshopPropCanvasHandle | null>>({});
  const occupiedKeyRef = React.useRef('');
  const occupiedSet = React.useMemo(() => new Set(occupiedKey ? occupiedKey.split(',') : []), [occupiedKey]);
  const [, refresh] = React.useReducer((n) => n + 1, 0);
  const scaleRef = React.useRef(scale);
  scaleRef.current = scale;
  const playFx = React.useCallback((id: string, kind: PropFxKind, strength?: number) => {
    if (id.startsWith('workshop-')) {
      setFxSignals((prev) => ({
        ...prev,
        [id]: { seq: (prev[id]?.seq ?? 0) + 1, kind, strength },
      }));
      return;
    }
    const behaviour = getPetItem(id)?.behaviour as PropBehaviour | undefined;
    animatePropImage(backImg.current[id], behaviour, kind, strength);
    animatePropImage(frontImg.current[id], behaviour, kind, strength);
  }, []);
  const workAreasNow = () => areas.current.length ? areas.current : [{ x: 0, y: 0, w: window.innerWidth, h: window.innerHeight }];
  const monitorFor = (x: number, y: number, list: readonly WorkAreaRect[]) => monitorAt(x, y - 1, list) ?? nearestWorkArea(x, y, list);
  const blocked = (supportId: string) => {
    const support = positions.current.find((v) => v.id === supportId);
    return !!support && petIsOnSupport(lastActors.current, support, scaleRef.current);
  };
  const hasFrontWall = (propId: string) => {
    const base = baseItemId(propId);
    return getPetItem(propId)?.behaviour === 'tunnel' || base === 'workshop-plush_pet_bed' || base === 'workshop-mini_shopping_cart';
  };
  const setBoxLid = (id: string, closed: boolean) => {
    positions.current = positions.current.map((prop) => prop.id === id ? { ...prop, boxClosed: closed || undefined } : prop);
    propHandles.current[id]?.setBoxClosed(closed);
    frontHandles.current[id]?.setBoxClosed(closed);
  };
  const toggleBoxLid = (id: string) => {
    const box = positions.current.find((prop) => prop.id === id && isBoxPropId(prop.id));
    if (!box) return false;
    setBoxLid(id, !box.boxClosed);
    playFx(id, 'wobble', 0.8);
    save(positions.current, [id]);
    return true;
  };
  /** Writes every prop element's position and stacking order straight to the DOM (no React state). */
  const place = (actors: readonly PetActor[], s: number) => {
    const layout = layoutProps(positions.current, s);
    const z = new Map<string, number>();
    const order = [...positions.current].sort((a, b) => (a.on ? 1 : 0) - (b.on ? 1 : 0));
    const activeWorkshop: string[] = [];
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const openedBoxes: string[] = [];
    for (const p of order) {
      const at = layout.get(p.id)!;
      const yaw = fineYawRef.current;
      const d = getPropDimensions(p.id, s, p.size, yaw?.id === p.id ? yaw.rotation : p.rotation, p.rotationX, p.rotationZ);
      let closedBox = isBoxPropId(p.id) && Boolean(p.boxClosed);
      const occupants = actors.filter((a) => !a.output?.hidden && a.output?.inPropId === p.id);
      const occupant = occupants[0];
      if (isKeycapPropId(p.id)) {
        // Keycap physically sinks ONLY while a pet's feet are actually touching the cap, springing back up during mid-air bounces!
        const capFeetY = at.baseY - d.feetAboveFloor;
        const feetTouching = actors.some(
          (a) => !a.output?.hidden && a.output?.inPropId === p.id && Math.abs(a.output.y - capFeetY) <= 8 * s,
        );
        propHandles.current[p.id]?.setPetPressed(feetTouching);
      } else if (occupant && p.id.startsWith('workshop-')) {
        activeWorkshop.push(p.id);
      }

      let shakeX = 0;
      let shakeY = 0;
      let shakeDeg = 0;
      if (closedBox && occupant) {
        if (boxTrapStart.current[p.id] === undefined) {
          boxTrapStart.current[p.id] = nowMs;
        }
        const trappedSec = (nowMs - boxTrapStart.current[p.id]) / 1000;
        if (trappedSec >= 30) {
          delete boxTrapStart.current[p.id];
          delete boxTrapLastRattle.current[p.id];
          closedBox = false;
          openedBoxes.push(p.id);
          setBoxLid(p.id, false);
          playFx(p.id, 'wobble', 1.6);
          for (const a of actors) {
            if (a.output?.inPropId === p.id) {
              if (a.stage) a.stage.style.display = '';
              if (a.hitbox) a.hitbox.style.display = '';
            }
          }
        } else {
          const progress = Math.min(1, trappedSec / 30);
          const intensity = progress * progress;
          if (trappedSec > 1.5) {
            const freq = 18 + progress * 28;
            const ampPx = (1.2 + intensity * 7.5) * s;
            const ampDeg = 0.6 + intensity * 4.2;
            shakeX = Math.sin(trappedSec * freq) * ampPx;
            shakeY = Math.cos(trappedSec * freq * 1.37) * ampPx * 0.45;
            shakeDeg = Math.sin(trappedSec * freq * 0.85) * ampDeg;
          }
          const rattleInterval = Math.max(350, 2400 - progress * 2000);
          if (nowMs - (boxTrapLastRattle.current[p.id] ?? 0) >= rattleInterval) {
            boxTrapLastRattle.current[p.id] = nowMs;
            playFx(p.id, 'wobble', 0.45 + progress * 1.15);
          }
        }
      } else if (isBoxPropId(p.id)) {
        delete boxTrapStart.current[p.id];
        delete boxTrapLastRattle.current[p.id];
      }

      const transform = shakeDeg !== 0
        ? `translate3d(${Math.round(at.x + d.left + shakeX)}px, ${Math.round(at.baseY + d.top + shakeY)}px, 0) rotate(${shakeDeg.toFixed(2)}deg)`
        : `translate3d(${Math.round(at.x + d.left)}px, ${Math.round(at.baseY + d.top)}px, 0)`;

      // The front wall obscures the body in the open pose; only a closed lid
      // hides the whole pet. Restore a non-hidden occupant on the very next paint.
      if (isBoxPropId(p.id)) {
        for (const a of occupants) {
          if (a.stage) a.stage.style.display = closedBox ? 'none' : '';
          if (a.hitbox) a.hitbox.style.display = closedBox ? 'none' : '';
        }
        const button = boxActions.current[p.id];
        const area = button ? monitorFor(at.x, at.floorY, workAreasNow()) : undefined;
        if (button) {
          button.style.left = (area
            ? boxActionLeft(Math.round(at.x + d.left), d.hitLeft, d.hitW, area)
            : d.hitLeft + d.hitW + BOX_ACTION_GAP) + 'px';
          button.style.top = Math.max(0, d.hitTop + d.hitH * 0.24 - BOX_ACTION_SIZE / 2) + 'px';
        }
      }

      // When dropping or jumping into an open box, split z-order across all occupants & entrants so every pet renders in front of the back lid & behind the front lid + box body.
      const boxEntrants = isBoxPropId(p.id) && !closedBox
        ? actors.filter((a) => {
            const out = a.output;
            if (!out || out.hidden) return false;
            if (a.state.mode === 'fall') {
              return Math.abs(out.x - at.x) <= d.halfW * 1.05
                && out.y <= at.floorY + 12
                && out.y >= at.floorY - d.h * 2.0;
            }
            if (a.state.mode === 'prop' && a.state.propVisit?.id === p.id) {
              return Math.abs(out.x - at.x) <= d.halfW * 1.15 && out.y <= at.floorY + 12;
            }
            return false;
          })
        : [];
      const lidRiders = closedBox ? actors.filter((a) => {
        const out = a.output;
        if (!out || out.hidden) return false;
        if (a.state.propVisit?.id === p.id && a.state.propVisit.onBoxLid) return true;
        return a.state.mode === 'fall' && a.state.dropFromY !== undefined &&
          Math.abs(out.x - at.x) <= d.halfW && out.y >= at.floorY - d.h * 2 && out.y <= at.floorY;
      }) : [];
      const activeActors = [...occupants, ...lidRiders];
      for (const e of boxEntrants) {
        if (!activeActors.includes(e)) activeActors.push(e);
      }
      const minActorZ = activeActors.length > 0 ? Math.min(...activeActors.map((a) => actorZ(a))) : null;
      const maxActorZ = activeActors.length > 0 ? Math.max(...activeActors.map((a) => actorZ(a))) : null;

      // The tunnel/box/cart front wall covers a pet inside it, not one standing on a tunnel's top (a dropped pet, BRIEF-I5 s7).
      const showFront = activeActors.length > 0 && !closedBox && hasFrontWall(p.id)
        && (isBoxPropId(p.id) || isCartPropId(p.id) || activeActors.some((a) => !petOnTopOf(a, p, s)));
      // A stacked item is drawn just above everything of its support (back, and the tunnel front while a pet is inside).
      const backZ = at.on ? (z.get(at.on) ?? 998 + Math.round(at.floorY) * 4) + 1 : minActorZ !== null ? minActorZ - 1 : 998 + Math.round(at.floorY) * 4;
      z.set(p.id, showFront && maxActorZ !== null ? maxActorZ + 2 : backZ);
      const b = back.current[p.id]; const f = front.current[p.id];
      if (b) { b.style.transform = transform; b.style.transformOrigin = '50% 100%'; b.style.width = `${d.w}px`; b.style.height = `${d.h}px`; b.style.zIndex = `${backZ}`; }
      if (f) { f.style.transform = transform; f.style.transformOrigin = '50% 100%'; f.style.width = `${d.w}px`; f.style.height = `${d.h}px`;
        f.style.display = showFront ? 'block' : 'none';
        f.style.zIndex = maxActorZ !== null ? `${maxActorZ + 2}` : ''; }
    }
    if (openedBoxes.length) {
      save(positions.current, openedBoxes);
    }
    const nextKey = activeWorkshop.join(',');
    if (nextKey !== occupiedKeyRef.current) {
      occupiedKeyRef.current = nextKey;
      setOccupiedKey(nextKey);
    }
  };
  /** Soft glow on the surface a dragged item would snap onto. */
  const glow = (id: string | null) => {
    if (glowing.current === id) return;
    const old = glowing.current ? backImg.current[glowing.current] : null;
    if (old) old.style.filter = '';
    glowing.current = id;
    const img = id ? backImg.current[id] : null;
    if (img) img.style.filter = TARGET_GLOW;
  };
  /** Tumble a knocked item off the far side (Web Animations), then make it a floor item and persist it. */
  const knock = (id: string, dir: -1 | 1, s: number) => {
    const item = positions.current.find((v) => v.id === id);
    const now = performance.now();
    if (!item?.on || item.locked || drag.current || knocking.current.has(id) || (knockAfter.current[id] ?? 0) > now) return;
    const landed = knockOffProp(positions.current, id, dir, workAreasNow(), s).find((v) => v.id === id);
    if (!landed || landed.on) return;
    knockAfter.current[id] = now + 90_000;
    knocking.current.add(id);
    const from = layoutProps(positions.current, s).get(id)!;
    const dx = landed.x - from.x; const dy = landed.y - from.baseY;
    const img = backImg.current[id];
    let anim: Animation | undefined;
    if (img && typeof img.animate === 'function') {
      img.style.transformOrigin = '50% 60%';
      anim = img.animate([
        { transform: 'translate(0px, 0px) rotate(0deg)' },
        { transform: `translate(${dx * .35}px, ${-18 * s}px) rotate(${dir * 120}deg)`, offset: .35 },
        { transform: `translate(${dx}px, ${dy}px) rotate(${dir * 360}deg)` },
      ], { duration: KNOCK_TUMBLE_MS, easing: 'cubic-bezier(.4, 0, .9, .6)', fill: 'forwards' });
    }
    window.setTimeout(() => {
      knocking.current.delete(id);
      const current = positions.current.find((v) => v.id === id);
      if (!current || current.on !== item.on || current.locked || drag.current ||
          current.dx !== item.dx || current.x !== item.x || current.y !== item.y) { anim?.cancel(); return; }
      positions.current = knockOffProp(positions.current, id, dir, workAreasNow(), scaleRef.current);
      place(lastActors.current, scaleRef.current);
      anim?.cancel();
      save(positions.current);
    }, KNOCK_TUMBLE_MS);
  };
  React.useEffect(() => { if (!drag.current) positions.current = [...placed]; }, [placed]);
  const renderings = placed.map(p => propSnapshotKey(p.id, p.rotation, p.rotationX, p.rotationZ)).join(',');
  React.useEffect(() => {
    let alive = true;
    if (!renderings) return;
    void loadItemsManifest().then(() => {
      if (alive) refresh();
      const entries = new Map(placed.map(p => [propSnapshotKey(p.id, p.rotation, p.rotationX, p.rotationZ), p]));
      for (const [key, p] of Array.from(entries)) {
        if (p.id.startsWith('workshop-')) continue;
        void loadPropSnapshot(p.id, p.rotation, p.rotationX, p.rotationZ).then((snap) => {
          if (alive) setSnaps(old => ({
            ...Object.fromEntries(Object.entries(old).filter(([previous]) => entries.has(previous))),
            [key]: snap,
          }));
        });
      }
    });
    return () => { alive = false; };
  }, [renderings, retryModel]);
  const checkCartConeCollision = (cartId: string, cartX: number, cartY: number, vx: number, s: number, nowMs: number): { hit: boolean; hard: boolean; dir: -1 | 1 } | null => {
    const cartProp = positions.current.find((v) => v.id === cartId);
    if (!cartProp || Math.abs(vx) < 60) return null;
    const cartD = getPropDimensions(cartId, s, cartProp.size, cartProp.rotation, cartProp.rotationX, cartProp.rotationZ);
    const dir: -1 | 1 = vx >= 0 ? 1 : -1;
    for (const c of positions.current) {
      if (!isConePropId(c.id) || c.on || !canMovePlacedProp(positions.current, c.id)) continue;
      if ((coneBumpCooldown.current[c.id] ?? 0) > nowMs) continue;
      if (Math.abs(c.y - cartY) > 44 * s) continue;
      const coneD = getPropDimensions(c.id, s, c.size, c.rotation, c.rotationX, c.rotationZ);
      if (Math.abs(cartX - c.x) >= cartD.halfW * 0.72 + coneD.halfW * 0.65) continue;

      coneBumpCooldown.current[c.id] = nowMs + 650;
      const absVx = Math.abs(vx);
      const hard = absVx > 420;
      coneVel.current[c.id] = {
        vx: dir * Math.max(260, Math.min(950, absVx * 0.85)),
        vy: -Math.min(280, Math.max(120, absVx * 0.35)),
      };
      playFx(c.id, 'wobble');
      playFx(cartId, 'wobble');
      if (hard) {
        cartVel.current[cartId] = -dir * Math.min(240, absVx * 0.25);
      } else {
        delete cartVel.current[cartId];
      }
      onCartCrash?.({ cartId, dir, hard });
      return { hit: true, hard, dir };
    }
    return null;
  };
  React.useImperativeHandle(ref, () => ({
    toggleBoxLid,
    inputs(workAreas, s) {
      areas.current = workAreas;
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const dt = lastInputMs.current > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - lastInputMs.current) / 1000)) : 0.016;
      lastInputMs.current = nowMs;
      const activeCartIds = Object.keys(cartVel.current);
      if (activeCartIds.length > 0 && workAreas.length > 0) {
        let settledAny = false;
        positions.current = positions.current.map((p) => {
          const vx0 = cartVel.current[p.id];
          if (vx0 === undefined || drag.current?.id === p.id || p.on) return p;
          if (!canMovePlacedProp(positions.current, p.id)) { delete cartVel.current[p.id]; return p; }
          let vx = vx0;
          const d = getPropDimensions(p.id, s, p.size, p.rotation, p.rotationX, p.rotationZ);
          const wa = monitorFor(p.x, p.y, workAreas);
          const lo = wa.x + d.halfW + 4;
          const hi = Math.max(lo, wa.x + wa.w - d.halfW - 4);
          let nextX = p.x + vx * dt;
          let nextFacing = p.facing;
          if (nextX <= lo) {
            nextX = lo;
            vx = Math.abs(vx) * 0.55;
            if ((p.facing ?? 'right') !== 'front') {
              nextFacing = 'right';
              propHandles.current[p.id]?.setFacing('right');
              frontHandles.current[p.id]?.setFacing('right');
            }
          } else if (nextX >= hi) {
            nextX = hi;
            vx = -Math.abs(vx) * 0.55;
            if ((p.facing ?? 'right') !== 'front') {
              nextFacing = 'left';
              propHandles.current[p.id]?.setFacing('left');
              frontHandles.current[p.id]?.setFacing('left');
            }
          }
          const hit = checkCartConeCollision(p.id, nextX, wa.y + wa.h, vx, s, nowMs);
          if (hit) {
            vx = cartVel.current[p.id] ?? 0;
            if (Math.abs(vx) < 18) settledAny = true;
          }
          const dx = nextX - p.x;
          if (Math.abs(dx) > 0.05) {
            const effS = clampDeskPetScale(s) * clampObjectSize(p.size);
            const deltaUnits = dx / (ITEM_PX_PER_UNIT * effS);
            propHandles.current[p.id]?.driveCart(deltaUnits);
            frontHandles.current[p.id]?.driveCart(deltaUnits);
          }
          vx *= Math.exp(-2.1 * dt);
          if (Math.abs(vx) < 18) {
            delete cartVel.current[p.id];
            settledAny = true;
          } else {
            cartVel.current[p.id] = vx;
          }
          return { ...p, x: nextX, y: wa.y + wa.h, ...(nextFacing ? { facing: nextFacing } : {}) };
        });
        if (settledAny) {
          save(positions.current);
        }
      }
      const activeConeIds = Object.keys(coneVel.current);
      if (activeConeIds.length > 0 && workAreas.length > 0) {
        let settledCone = false;
        positions.current = positions.current.map((p) => {
          const vel = coneVel.current[p.id];
          if (!vel || drag.current?.id === p.id || p.on) return p;
          if (!canMovePlacedProp(positions.current, p.id)) { delete coneVel.current[p.id]; return p; }
          let { vx, vy } = vel;
          const d = getPropDimensions(p.id, s, p.size, p.rotation, p.rotationX, p.rotationZ);
          const wa = monitorFor(p.x, p.y, workAreas);
          const lo = wa.x + d.halfW + 4;
          const hi = Math.max(lo, wa.x + wa.w - d.halfW - 4);
          const floorY = wa.y + wa.h;
          vy += 1200 * dt;
          let nextX = p.x + vx * dt;
          let nextY = p.y + vy * dt;
          if (nextX <= lo) {
            nextX = lo;
            vx = Math.abs(vx) * 0.5;
          } else if (nextX >= hi) {
            nextX = hi;
            vx = -Math.abs(vx) * 0.5;
          }
          if (nextY >= floorY) {
            nextY = floorY;
            if (Math.abs(vy) > 60) {
              vy = -vy * 0.35;
              vx *= 0.78;
            } else {
              vy = 0;
              vx *= Math.exp(-5 * dt);
            }
          }
          if (Math.abs(vx) < 18 && Math.abs(vy) < 25 && nextY >= floorY - 1) {
            delete coneVel.current[p.id];
            nextY = floorY;
            settledCone = true;
          } else {
            coneVel.current[p.id] = { vx, vy };
          }
          return { ...p, x: nextX, y: nextY };
        });
        if (settledCone) {
          save(positions.current);
        }
      }
      const flyingCones = drag.current?.id ? [drag.current.id, ...Object.keys(coneVel.current)] : Object.keys(coneVel.current);
      if (workAreas.length) {
        positions.current = positions.current.map((p) =>
          flyingCones.includes(p.id) || p.on ? p : settleProps([p], workAreas, s)[0],
        );
        if (positions.current.some((p) => p.on)) {
          positions.current = settleProps(positions.current, workAreas, s, flyingCones[0] ?? null);
        }
      }
      return toPetPropInputs(positions.current, s);
    },
    surfaces(s) {
      return propToySurfaces(positions.current, s);
    },
    paint(iterable, s) {
      const actors = Array.from(iterable);
      lastActors.current = actors;
      for (const actor of actors) {
        const fx = actor.output?.propFx;
        if (fx && lastFxSeq.current.get(actor) !== fx.seq) {
          lastFxSeq.current.set(actor, fx.seq);
          if (fx.kind === 'knock') knock(fx.id, fx.dir ?? 1, s);
          else if (fx.kind === 'nudge') {
            const now = performance.now();
            if (!drag.current && !knocking.current.has(fx.id) && (knockAfter.current[fx.id] ?? 0) <= now) {
              const moved = nudgeStackedProp(positions.current, fx.id, fx.dir ?? 1, s);
              if (moved) {
                knockAfter.current[fx.id] = now + 35_000;
                positions.current = moved;
                save(moved);
              }
            }
          }
          else if (!positions.current.find((p) => p.id === fx.id)?.locked) playFx(fx.id, fx.kind, fx.strength);
        }
      }
      place(actors, s);
    },
  }));
  const pointerUp = (event: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    if (active.moved) onDragging(false);
    glow(null);
    const wasKeycap = isKeycapPropId(active.id);
    if (wasKeycap) {
      propHandles.current[active.id]?.setManualPressed(false);
    }
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* synthetic events */ }
    // A swipe on a locked prop must not turn into an accidental tap action.
    if (!active.moved && !canMovePlacedProp(positions.current, active.id) &&
        Math.hypot(event.clientX - active.x, event.clientY - active.y) > 5) return;
    if (!cancelled && !active.moved && Math.hypot(event.clientX - active.x, event.clientY - active.y) <= 5) {
      const target = positions.current.find((v) => v.id === active.id);
      if (target && onOrder?.(target, event.clientX, event.clientY)) return;
    }
    if (wasKeycap && !active.moved) {
      if (!cancelled && soundVolume > 0.001) {
        const currentProp = positions.current.find((v) => v.id === active.id);
        playKeycapSound(currentProp?.soundProfile ?? DEFAULT_KEYCAP_SOUND_PROFILE, 'up', soundVolume);
      }
      return;
    }
    const workAreas = workAreasNow();
    clearTimeout(tipTimeout.current);
    tipTimeout.current = setTimeout(() => setDropHint(null), 2400);
    if (cancelled) setDropHint(null);
    positions.current = active.moved && !cancelled
      ? dropProp(positions.current, active.id, workAreas, scale, blocked)
      : settleProps(positions.current.map((v) => v.id === active.id && !v.on ? { ...v, on: undefined, dx: undefined } : v), workAreas, scale);
    const p = positions.current.find((v) => v.id === active.id)!;
    if (active.moved && !cancelled && p.on) knockAfter.current[p.id] = performance.now() + 12_000;
    if (isCartPropId(active.id) && active.moved && !cancelled && !p.on && Math.abs(active.vx) > 90) {
      // Launch car-like coasting momentum on swift cart flick!
      cartVel.current[active.id] = Math.max(-2200, Math.min(2200, active.vx));
    }
    if (!active.moved && !cancelled && isBoxPropId(p.id)) {
      const mainHitbox = back.current[p.id]?.querySelector('[data-pet-prop-hit]');
      const rect = (mainHitbox ?? event.currentTarget).getBoundingClientRect();
      const relY = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0.5;
      const frontHit = event.currentTarget.hasAttribute('data-pet-box-front-hit');
      if (p.boxClosed || relY <= (frontHit ? 0.60 : 0.52)) {
        toggleBoxLid(p.id);
        return;
      }
    }
    save(positions.current);
    if (!cancelled && !active.moved) {
      if (isUsageBloomPropId(p.id)) {
        const canvas = propHandles.current[p.id];
        if (!canvas?.activateUsageBloom(event.clientX, event.clientY)) {
          const display = canvas?.usageBloomDisplay();
          if (display) onUsageBloomOpen?.(display, p.id);
        }
        return;
      }
      if (isBoomboxPropId(p.id)) {
        playFx(p.id, 'wobble');
        if (onBoomboxOpen && (event.pointerType === 'touch' || window.matchMedia('(pointer: coarse) and (hover: none)').matches)) {
          const anchor = (back.current[p.id] ?? event.currentTarget).getBoundingClientRect();
          onBoomboxOpen(p.id, anchor);
        } else {
          if (onBoomboxOpen && (event.pointerType === 'touch' || window.matchMedia('(pointer: coarse) and (hover: none)').matches)) {
          const anchor = (back.current[p.id] ?? event.currentTarget).getBoundingClientRect();
          onBoomboxOpen(p.id, anchor);
        } else {
          onBoomboxAction?.('toggle');
        }
        }
      } else if (isBoxPropId(p.id)) {
        playFx(p.id, 'wobble');
        onPlay?.(p);
      } else if (getPetItem(p.id)?.behaviour === 'camera') {
        playFx(p.id, 'flash');
        onCamera(p);
        onPlay?.(p);
      } else if (p.id.startsWith('workshop-')) {
        playFx(p.id, 'wobble');
        onPlay?.(p);
      } else {
        onPlay?.(p);
      }
    }
  };
  const initial = layoutProps(placed, clampDeskPetScale(scale));
  return <>
    {dropHint && !hidden && <div role="status" className="pointer-events-none fixed z-[100] max-w-[240px] rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface-raised)] px-2 py-1 text-xs text-[var(--sk-ink)] shadow-md"
      style={{ left: dropHint.x, top: dropHint.y }}>{dropHint.text}</div>}
    {placed.map((p) => {
    const liveYaw = fineYaw?.id === p.id ? fineYaw.rotation : undefined;
    const d = getPropDimensions(p.id, scale, p.size, liveYaw ?? p.rotation, p.rotationX, p.rotationZ);
    const at = initial.get(p.id) ?? { x: p.x, baseY: p.y };
    const snapshotKey = propSnapshotKey(p.id, p.rotation, p.rotationX, p.rotationZ);
    const loaded = snaps[snapshotKey] ?? snaps[propSnapshotKey(p.id)];
    const snap = loaded ?? fallbackPropSnapshot(p.id);
    const isLiveModel = p.id.startsWith('workshop-');
    const status = isLiveModel ? workshopStatus[p.id] ?? 'loading' : loaded?.modelStatus ?? (loaded ? 'ready' : 'loading');
    const retryItemModel = () => {
      if (isLiveModel) setWorkshopStatus(old => ({...old, [p.id]: 'loading'}));
      else setSnaps(old => {
        const next = {...old};
        delete next[snapshotKey];
        if (next[propSnapshotKey(p.id)]?.modelStatus) delete next[propSnapshotKey(p.id)];
        return next;
      });
      setRetryModel(old => ({...old, [p.id]: (old[p.id] ?? 0) + 1}));
    };
    const style = { width: d.w, height: d.h, transform: `translate3d(${Math.round(at.x + d.left)}px, ${Math.round(at.baseY + d.top)}px, 0)`, display: hidden ? 'none' : undefined };
    const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      delete cartVel.current[p.id];
      clearTimeout(tipTimeout.current);
      setDropHint(null);
      // Grab where it is drawn (a stacked item stands on its support's top, not on the floor).
      const live = layoutProps(positions.current, scale).get(p.id) ?? { x: p.x, baseY: p.y };
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      drag.current = { id: p.id, offX: live.x - e.clientX, offY: live.baseY - (p.screenOffsetY ?? 0) - e.clientY, x: e.clientX, y: e.clientY,
        prevX: live.x, prevT: nowMs, vx: 0, moved: false };
      if (isKeycapPropId(p.id) && !ordering) {
        // Imperative zero-latency press + sound in the same frame (no React re-render or dragshield lag on rapid clicks!)
        propHandles.current[p.id]?.setManualPressed(true);
        if (soundVolume > 0.001) {
          playKeycapSound(p.soundProfile ?? DEFAULT_KEYCAP_SOUND_PROFILE, 'down', soundVolume);
        }
      }
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    };
    const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
      const active = drag.current; if (!active || active.id !== p.id || knocking.current.has(p.id) ||
        !canMovePlacedProp(positions.current, p.id)) return;
      if (!active.moved && Math.hypot(e.clientX - active.x, e.clientY - active.y) > 5) {
        active.moved = true;
        onDragging(true);
        if (isKeycapPropId(p.id)) {
          propHandles.current[p.id]?.setManualPressed(false);
        }
        positions.current = liftProp(positions.current, p.id, scale);
      }
      if (!active.moved) return;
      const x = e.clientX + active.offX;
      let y = e.clientY + active.offY;
      if (isCartPropId(p.id)) {
        const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const dx = x - active.prevX;
        const dtSec = Math.max(0.004, (nowMs - active.prevT) / 1000);
        const instVx = dx / dtSec;
        active.vx = active.vx * 0.55 + instVx * 0.45;
        active.prevX = x;
        active.prevT = nowMs;
        // Glide smoothly along the floor when driving the cart horizontally near the bottom edge
        const wa = monitorFor(x, y, workAreasNow());
        if (wa && !p.screenOffsetY && Math.abs(y - (wa.y + wa.h)) < 48 * scale) {
          y = wa.y + wa.h;
        }
        const curProp = positions.current.find((v) => v.id === p.id);
        if (Math.abs(dx) > 0.1) {
          const effS = clampDeskPetScale(scale) * clampObjectSize(curProp?.size);
          const deltaUnits = dx / (ITEM_PX_PER_UNIT * effS);
          propHandles.current[p.id]?.driveCart(deltaUnits);
          frontHandles.current[p.id]?.driveCart(deltaUnits);
        }
        if (Math.abs(active.vx) > 90) {
          checkCartConeCollision(p.id, x, y, active.vx, scale, nowMs);
        }
      }
      positions.current = positions.current.map((v) =>
        v.id === p.id ? { ...v, x, y } : v,
      );
      const target = findStackTarget(positions.current, p.id, x, y, scale, blocked);
      glow(target?.on ?? null);
      const tooSmall = target ? null : tooSmallStackTarget(positions.current, p.id, x, y, scale);
      if (tooSmall) {
        const area = monitorFor(x, y, workAreasNow());
        setDropHint({
          x: Math.max(area.x + 8, Math.min(e.clientX + 16, area.x + area.w - 254)),
          y: Math.max(area.y + 8, Math.min(e.clientY + 16, area.y + area.h - 56)),
          text: 'Does not fit here. Try a smaller size or a wider, flat surface.',
        });
      } else setDropHint(null);
    };
    const isWorkshop = p.id.startsWith('workshop-');
    const isTaskDesk = baseItemId(p.id) === DEV_TASK_DESK_ID;
    const orderAction = orderLabel?.(p.id);
    const interactiveCursor = orderAction ? 'crosshair' : isKeycapPropId(p.id) || isBoomboxPropId(p.id) ? 'pointer' : 'grab';
    const hit = bodyHitProps(propBodyHitShape(p.id, !!(p.rotationX || p.rotationZ)), {
      left: d.hitLeft, top: d.hitTop, width: d.hitW, height: d.hitH, cursor: interactiveCursor,
    });
    const interactiveHandlers = {
      onContextMenu: (e: React.MouseEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        const rect = (back.current[p.id] ?? e.currentTarget).getBoundingClientRect();
        onMenu?.(p.id, e.clientX, e.clientY, rect);
      },
      onPointerDown: startDrag,
      onPointerMove: moveDrag,
      onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => pointerUp(e),
      onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => pointerUp(e, true),
    };
    return <div className="contents group/box-lid" key={p.id}>
      <div ref={(el) => { back.current[p.id] = el; }} data-pet-prop={p.id} data-item-rotation={liveYaw ?? p.rotation ?? 0} aria-label={getPetItem(p.id)?.displayName}
        data-pet-order-action={orderAction} title={orderAction ?? (isTaskDesk ? 'Right-click to open Task Desk; drag to move' : isUsageBloomPropId(p.id) ? 'Drag to move • click to open Usage Bloom' : undefined)}
        tabIndex={isTaskDesk ? 0 : undefined}
        onKeyDown={isTaskDesk ? (e) => {
          if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'ContextMenu') return;
          e.preventDefault();
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          onMenu?.(p.id, rect.left + rect.width / 2, rect.top + rect.height / 2, rect);
        } : undefined}
        className="group/prop-controls pointer-events-none absolute left-0 top-0 touch-none select-none"
        style={isWorkshop ? style : { ...style, cursor: interactiveCursor }}
        {...(isWorkshop ? {} : interactiveHandlers)}>
        {isWorkshop ? (
          <>
            {!ordering && isBoxPropId(p.id) ? (
              <button
                ref={(el) => { boxActions.current[p.id] = el; }}
                type="button"
                data-pet-box-lid-action={p.id}
                aria-label={p.boxClosed ? 'Open box lid' : 'Close box lid'}
                title={p.boxClosed ? 'Open box lid' : 'Close box lid'}
                className="deskorb-interactive tauri-interactive pointer-events-auto absolute grid cursor-pointer place-items-center rounded-full text-[var(--sk-ink)] opacity-0 group-hover/box-lid:opacity-100 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--sk-accent)] motion-safe:transition-opacity [@media(hover:none)]:opacity-100"
                style={{
                  left: d.hitLeft + d.hitW + BOX_ACTION_GAP,
                  top: Math.max(0, d.hitTop + d.hitH * .24 - BOX_ACTION_SIZE / 2),
                  height: BOX_ACTION_SIZE, width: BOX_ACTION_SIZE,
                }}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => { event.stopPropagation(); toggleBoxLid(p.id); }}
              >
                <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full border border-[var(--sk-border)] bg-[var(--sk-surface)] shadow-sm">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3.5 7.5h9v6h-9z" />
                    {p.boxClosed
                      ? <path d="M3 6h10M8 5V1.8M6.2 3.3 8 1.5l1.8 1.8" />
                      : <path d="M3.5 7.5 2 4.5h5l1 3 1-3h5l-1.5 3M8 9.3v2.8m-1.5-1.5L8 12.2l1.5-1.6" />}
                  </svg>
                </span>
              </button>
            ) : null}
            <div ref={(el) => { backImg.current[p.id] = el as unknown as HTMLImageElement | null; }} className="pointer-events-none block h-full w-full">
              <WorkshopPropCanvas
                ref={(h) => { propHandles.current[p.id] = h; }}
                key={retryModel[p.id] ?? 0}
                onModelStatus={value => setWorkshopStatus(old => old[p.id] === value ? old : ({...old, [p.id]: value}))}
                id={p.id}
                width={d.w}
                height={d.h}
                hidden={hidden}
                interacting={!isBoomboxPropId(p.id) && occupiedSet.has(p.id)}
                radioPlaying={isBoomboxPropId(p.id) && musicPlaying}
                capColor={p.capColor}
                switchColor={p.switchColor}
                soundProfile={p.soundProfile}
                soundVolume={soundVolume}
                facing={p.facing}
                rotation={liveYaw ?? p.rotation}
                rotationX={p.rotationX}
                rotationZ={p.rotationZ}
                boxClosed={p.boxClosed}
                boxLabelText={p.boxLabelText}
                boxLabelColor={p.boxLabelColor}
                boxTexture={p.boxTexture}
                treeDecor={p.treeDecor}
                fxSignal={fxSignals[p.id]}
              />
            </div>
            <div
              data-pet-prop-hit={p.id}
              className="deskorb-interactive tauri-interactive pointer-events-auto absolute touch-none select-none"
              {...hit}
              {...interactiveHandlers}
            />
              {!ordering && isBoomboxPropId(p.id) ? (
                <div
                  data-boombox-controls={p.id}
                  className="deskorb-interactive tauri-interactive pointer-events-none absolute flex -translate-x-1/2 -translate-y-full opacity-0 items-center gap-0.5 rounded-full border border-[var(--sk-border)] bg-[var(--sk-surface)]/95 px-1.5 py-0.5 text-[10px] text-[var(--sk-ink)] shadow-md group-hover/prop-controls:pointer-events-auto group-hover/prop-controls:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100 [@media(hover:none)]:!hidden"
                  style={{ left: d.hitLeft + d.hitW * .5, top: d.hitTop + d.hitH - 4 }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button type="button" title="Previous song" aria-label="Previous song" className="rounded px-1 py-0.5 hover:bg-[var(--sk-surface-raised)]" onClick={() => onBoomboxAction?.('prev')}>⏮</button>
                  <button type="button" title={musicPlaying ? 'Pause' : 'Play'} aria-label={musicPlaying ? 'Pause' : 'Play'} className="rounded px-1.5 py-0.5 font-semibold hover:bg-[var(--sk-surface-raised)]" onClick={() => onBoomboxAction?.('toggle')}>{musicPlaying ? '⏸' : '▶'}</button>
                  <button type="button" title="Stop" aria-label="Stop" className="rounded px-1 py-0.5 hover:bg-[var(--sk-surface-raised)]" onClick={() => onBoomboxAction?.('stop')}>⏹</button>
                  <button type="button" title="Next song" aria-label="Next song" className="rounded px-1 py-0.5 hover:bg-[var(--sk-surface-raised)]" onClick={() => onBoomboxAction?.('next')}>⏭</button>
                </div>
              ) : null}
          </>
        ) : (
          <>
            <div data-pet-prop-hit={p.id} className="deskorb-interactive tauri-interactive pointer-events-auto absolute touch-none" {...hit} />
            <img ref={(el) => { backImg.current[p.id] = el; }} src={snap.back} alt="" draggable={false} className="pointer-events-none block h-full w-full"
              style={{ visibility: liveYaw !== undefined && yawReady ? 'hidden' : undefined }} />
            {liveYaw !== undefined ? (
              <PlacedItemLiveYaw item={{ type: 'prop', id: p.id }} rotation={liveYaw} rotationX={p.rotationX} rotationZ={p.rotationZ}
                onReady={setYawReady} frontCanvas={yawFrontCanvas} />
            ) : null}
          </>
        )}
        {status !== 'ready' && <div data-model-status={status} role="status"
          className="pointer-events-none absolute left-1/2 top-1/2 z-20 flex max-w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 flex-col items-center whitespace-nowrap rounded-lg border border-slate-500 bg-slate-950/95 px-2 py-1 text-center text-[11px] leading-snug text-white shadow-lg"
          onPointerDown={e => e.stopPropagation()} onContextMenu={e => { e.preventDefault(); e.stopPropagation(); }}>
          <span className="flex items-center gap-1">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M8 2v7m-3-3 3 3 3-3M3 10v3h10v-3" /></svg>
            {status === 'loading' ? 'Loading model…' : status === 'unavailable' ? '3D preview unavailable' : 'Model download failed'}
          </span>
          {status !== 'loading' && <button type="button" aria-label={'Retry model for ' + (getPetItem(p.id)?.displayName ?? 'item')}
            className="deskorb-interactive tauri-interactive pointer-events-auto mt-0.5 min-h-8 rounded px-2 text-xs font-semibold text-sky-200 underline focus-visible:outline focus-visible:outline-2"
            onClick={e => {e.stopPropagation(); retryItemModel();}}>{status === 'failed' ? 'Retry download' : 'Try again'}</button>}
        </div>}
      </div>
      <div ref={(el) => { front.current[p.id] = el; }} data-pet-prop-front={p.id} data-pet-order-action={orderAction}
        className="pointer-events-none absolute left-0 top-0" style={{ ...style, display: 'none' }}>
        {isWorkshop && hasFrontWall(p.id) ? (
          <>
            <div ref={(el) => { frontImg.current[p.id] = el as unknown as HTMLImageElement | null; }} className="pointer-events-none block h-full w-full">
              <WorkshopPropCanvas
                ref={(h) => { frontHandles.current[p.id] = h; }}
                key={retryModel[p.id] ?? 0}
                id={p.id}
                width={d.w}
                height={d.h}
                hidden={hidden}
                interacting={occupiedSet.has(p.id)}
                facing={p.facing}
                rotation={liveYaw ?? p.rotation}
                rotationX={p.rotationX}
                rotationZ={p.rotationZ}
                boxClosed={p.boxClosed}
                boxLabelText={p.boxLabelText}
                boxLabelColor={p.boxLabelColor}
                boxTexture={p.boxTexture}
                fxSignal={fxSignals[p.id]}
                clipFrontZ={isBoxPropId(p.id) ? 0.12 : isCartPropId(p.id) ? 0.08 : 0.05}
              />
            </div>
            {isBoxPropId(p.id) || isCartPropId(p.id) ? (
              <div
                data-pet-box-front-hit={isBoxPropId(p.id) ? p.id : undefined}
                className="deskorb-interactive tauri-interactive pointer-events-auto absolute touch-none select-none"
                {...bodyHitProps('prop-front', { left: d.hitLeft, top: d.hitTop + d.hitH * (isBoxPropId(p.id) ? 0.34 : 0.42), width: d.hitW,
                  height: d.hitH * (isBoxPropId(p.id) ? 0.66 : 0.58), cursor: interactiveCursor })}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const rect = (back.current[p.id] ?? e.currentTarget).getBoundingClientRect();
                  onMenu?.(p.id, e.clientX, e.clientY, rect);
                }}
                onPointerDown={startDrag}
                onPointerMove={moveDrag}
                onPointerUp={(e) => pointerUp(e)}
                onPointerCancel={(e) => pointerUp(e, true)}
              />
            ) : null}
          </>
        ) : (
          <>
            <img ref={(el) => { frontImg.current[p.id] = el; }} src={snap.front} alt="" draggable={false} className="block h-full w-full"
              style={{ visibility: !isWorkshop && liveYaw !== undefined && yawReady ? 'hidden' : undefined }} />
            {!isWorkshop && liveYaw !== undefined ? (
              <canvas ref={setYawFrontCanvas} className="pointer-events-none absolute inset-0 h-full w-full" />
            ) : null}
          </>
        )}
      </div>
    </div>;
  })}</>;
});
DeskPetProps.displayName = 'DeskPetProps';
import { PlacedItemLiveYaw } from './PlacedItemLiveYaw';
