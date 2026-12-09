import { getFoodSpec, getToyTuning, getToyRenderAnchor, isFishTreat } from './petItems';
import {
  edgeNeighbor,
  monitorAt,
  nearestSurfaceBelow,
  nearestWorkArea,
  normalizedWorkAreas,
  orbSurface,
  visiblePerchSegments,
  type Surface,
  type WindowRect,
  type WorkAreaRect,
} from './perch';
import type { RectBox } from './petGestures';
import type { OrbRectInput, PetToyReaction, ToyBrainInput } from './petBrain';
import { clampDeskPetScale, clampToySize, DEFAULT_DESK_PET_SCALE, DEFAULT_TOY_SIZE } from './settings';

export type ToyKind = 'none' | 'yarn' | 'feather' | 'treat';

export interface ToyDimensions {
  scale: number;
  w: number;
  h: number;
  radius: number;
  minPerchWidth: number;
  orbSitOffsetPx: number;
}

export interface ToyDragSample {
  x: number;
  y: number;
  time: number;
}

export interface FeatherSpeedSample {
  dt: number;
  dist: number;
}

export interface ToyPointerInput {
  phase: 'down' | 'move' | 'up' | 'cancel';
  x: number;
  y: number;
  time: number;
}

export interface ToyState {
  itemId: string | null;
  kind: ToyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angleDeg: number;
  facing: -1 | 1;
  dragFacingX: number;
  dragging: boolean;
  dragOffsetX: number;
  dragOffsetY: number;
  dragSamples: ToyDragSample[];
  surfaceKind: 'ground' | 'window' | 'orb' | 'prop' | null;
  surfaceWindowId: string | number | null;
  /** Resting on a placed item's top (kind 'prop'): its id and the surface centre/y last frame (it rides along). */
  surfacePropId?: string | null;
  surfacePropX?: number;
  surfacePropY?: number;
  /** Batted off this item's top: ignore it as a landing surface until the toy lands somewhere. */
  skipPropId?: string | null;
  surfaceWinX: number;
  surfaceWinY: number;
  surfaceOrbX: number;
  surfaceOrbY: number;
  yarnBatsRemaining: number;
  yarnInitialBats?: number;
  yarnStillSec: number;
  eating: boolean;
  featherPrevX: number;
  featherPrevY: number;
  hasFeatherPrev: boolean;
  featherSamples: FeatherSpeedSample[];
  featherSpeed: number;
  treatCooldownSec: number;
  time: number;
  interactSeq?: number;
}

export interface ToyStepInput {
  cursor: { x: number; y: number } | null;
  windows: readonly WindowRect[];
  workAreas: readonly WorkAreaRect[];
  orb: OrbRectInput | null;
  focusRunning: boolean;
  fullscreen: boolean;
  enabled: boolean;
  rested: boolean;
  scale?: number;
  toySize?: number;
  perchOnWindows?: boolean;
  pointerEvents?: readonly ToyPointerInput[];
  petReaction?: PetToyReaction | null;
  /** Flat tops of placed items (placedProps `propToySurfaces`). Absent/empty = legacy behaviour. */
  propSurfaces?: readonly Surface[];
}

export interface ToyOutput {
  itemId: string | null;
  kind: ToyKind;
  hidden: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  renderX: number;
  renderY: number;
  angleDeg: number;
  facing: -1 | 1;
  dragging: boolean;
  interactive: boolean;
  interactiveRect: RectBox;
  surfaceKind: 'ground' | 'window' | 'orb' | 'prop' | null;
  featherSpeed: number;
  treatCooldownRemainingSec: number;
}

export const TREAT_COOLDOWN_SECONDS = 10 * 60;

const GRAVITY_PX = 2400;
const FLICK_WINDOW_SEC = 0.14;
const FEATHER_SPEED_WINDOW_SEC = 0.30;
const MAX_FLICK_SPEED_PX = 1800;
const INITIAL_YARN_BATS = 5;
const ZERO_RECT: RectBox = Object.freeze({ x: 0, y: 0, w: 0, h: 0 });

function initialYarnBatsFor(itemId: string | null | undefined, time: number, x: number): number {
  if (!itemId) return INITIAL_YARN_BATS;
  const tuning = getToyTuning('yarn', itemId);
  if (tuning.play === 'nudge') {
    return 4 + (Math.floor(Math.abs(time * 7 + x)) % 3);
  }
  return tuning.bats ?? INITIAL_YARN_BATS;
}

function clamp(v: number, min: number, max: number): number {
  return max < min ? (min + max) / 2 : v < min ? min : v > max ? max : v;
}

export function getToyDimensions(
  kind: ToyKind,
  scale: number = DEFAULT_DESK_PET_SCALE,
  toySize: number = DEFAULT_TOY_SIZE,
  itemId: string | null = null,
): ToyDimensions {
  const s = clampDeskPetScale(scale);
  // Sizes are relative to the cat (scale) times the owner's Toy size setting.
  const t = s * clampToySize(toySize);
  if (kind === 'yarn') {
    const size = Math.round(getToyTuning(kind, itemId).size * t);
    return {
      scale: s,
      w: size,
      h: size,
      radius: size / 2,
      minPerchWidth: Math.max(28, Math.round(44 * s)),
      orbSitOffsetPx: Math.max(2, Math.round(8 * s)),
    };
  }
  if (kind === 'feather') {
    const size = Math.round(getToyTuning(kind, itemId).size * t);
    return {
      scale: s,
      w: size,
      h: size,
      radius: size / 2,
      minPerchWidth: Math.max(28, Math.round(44 * s)),
      orbSitOffsetPx: Math.max(2, Math.round(8 * s)),
    };
  }
  if (kind === 'treat') {
    // The fish treat (no item id) keeps its legacy 64 x 44 box; each N1 food has its own.
    const [fw, fh] = isFishTreat(itemId) ? [64, 44] : getFoodSpec(itemId)?.size ?? [64, 44];
    const w = Math.round(fw * t);
    const h = Math.round(fh * t);
    return {
      scale: s,
      w,
      h,
      radius: h / 2,
      minPerchWidth: Math.max(28, Math.round(40 * s)),
      orbSitOffsetPx: Math.max(2, Math.round(8 * s)),
    };
  }
  return {
    scale: s,
    w: 0,
    h: 0,
    radius: 0,
    minPerchWidth: 32,
    orbSitOffsetPx: Math.max(2, Math.round(8 * s)),
  };
}

export function createInitialToyState(options?: {
  treatCooldownSec?: number;
  now?: number;
}): ToyState {
  return {
    kind: 'none',
    itemId: null,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angleDeg: 0,
    facing: 1,
    dragFacingX: 0,
    dragging: false,
    dragOffsetX: 0,
    dragOffsetY: 0,
    dragSamples: [],
    surfaceKind: null,
    surfaceWindowId: null,
    surfaceWinX: 0,
    surfaceWinY: 0,
    surfaceOrbX: 0,
    surfaceOrbY: 0,
    yarnBatsRemaining: 0,
    yarnStillSec: 0,
    eating: false,
    featherPrevX: 0,
    featherPrevY: 0,
    hasFeatherPrev: false,
    featherSamples: [],
    featherSpeed: 0,
    treatCooldownSec: Math.max(0, options?.treatCooldownSec ?? 0),
    time: options?.now ?? 0,
    interactSeq: 0,
  };
}

function clampToWorkArea(
  x: number,
  y: number,
  halfW: number,
  height: number,
  workAreas: readonly WorkAreaRect[],
): { x: number; y: number; hitLeft: boolean; hitRight: boolean; workArea: WorkAreaRect } {
  const areas = normalizedWorkAreas(workAreas);
  const wa = monitorAt(x, y, areas) ?? nearestWorkArea(x, y, areas);
  const minX = wa.x + halfW;
  const maxX = wa.x + wa.w - halfW;
  const clampedX = clamp(x, minX, maxX);
  const minY = wa.y + Math.min(height, wa.h);
  const maxY = wa.y + wa.h;
  const clampedY = clamp(y, minY, maxY);
  return {
    x: clampedX,
    y: clampedY,
    hitLeft: x < minX,
    hitRight: x > maxX,
    workArea: wa,
  };
}

export function selectToy(
  prevState: ToyState,
  kind: ToyKind,
  opts: {
    petX: number;
    petY: number;
    facing: -1 | 1;
    cursor: { x: number; y: number } | null;
    workAreas: readonly WorkAreaRect[];
    focusRunning: boolean;
    enabled: boolean;
    rested: boolean;
    scale?: number;
    toySize?: number;
    itemId?: string | null;
  },
): { state: ToyState; selected: boolean; reason?: 'focus' | 'disabled' | 'cooldown' } {
  const scale = clampDeskPetScale(opts.scale);
  if (kind === 'none') {
    return {
      state: {
        ...prevState,
        kind: 'none',
        itemId: null,
        dragging: false,
        dragSamples: [],
        eating: false,
        surfaceKind: null,
        surfaceWindowId: null,
      },
      selected: true,
    };
  }
  if (!opts.enabled || opts.rested) {
    return {
      state: { ...prevState, kind: 'none', dragging: false, eating: false },
      selected: false,
      reason: 'disabled',
    };
  }
  if (opts.focusRunning) {
    return {
      state: { ...prevState, kind: 'none', dragging: false, eating: false },
      selected: false,
      reason: 'focus',
    };
  }
  if (kind === 'treat' && isFishTreat(opts.itemId) && prevState.treatCooldownSec > 0) {
    return { state: prevState, selected: false, reason: 'cooldown' };
  }

  const dims = getToyDimensions(kind, scale, opts.toySize, opts.itemId);
  const areas = normalizedWorkAreas(opts.workAreas);
  const wa = monitorAt(opts.petX, opts.petY, areas) ?? nearestWorkArea(opts.petX, opts.petY, areas);
  const roomRight = wa.x + wa.w - opts.petX;
  const roomLeft = opts.petX - wa.x;
  let dir: -1 | 1 = opts.facing;
  if (dir === 1 && roomRight < 90 * scale && roomLeft > roomRight) dir = -1;
  if (dir === -1 && roomLeft < 90 * scale && roomRight > roomLeft) dir = 1;

  if (kind === 'yarn') {
    const bats = initialYarnBatsFor(opts.itemId, prevState.time, opts.petX);
    const pos = clampToWorkArea(
      opts.petX + dir * 72 * scale,
      opts.petY - 64 * scale,
      dims.w / 2,
      dims.h,
      opts.workAreas,
    );
    return {
      state: {
        ...prevState,
        kind: 'yarn',
        itemId: opts.itemId ?? null,
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: -120 * scale,
        angleDeg: 0,
        facing: dir,
        dragging: false,
        dragSamples: [],
        surfaceKind: null,
        surfaceWindowId: null,
        yarnBatsRemaining: bats,
        yarnInitialBats: bats,
        yarnStillSec: 0,
        eating: false,
      },
      selected: true,
    };
  }

  if (kind === 'feather') {
    const pos = clampToWorkArea(opts.petX + dir * 82 * scale, opts.petY - 38 * scale, dims.w / 2, dims.h * .72, opts.workAreas);
    return {
      state: {
        ...prevState,
        kind: 'feather',
        itemId: opts.itemId ?? null,
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        angleDeg: 62,
        facing: dir,
        dragging: false,
        dragSamples: [],
        surfaceKind: null,
        surfaceWindowId: null,
        eating: false,
        featherPrevX: pos.x,
        featherPrevY: pos.y,
        hasFeatherPrev: true,
        featherSamples: [],
        featherSpeed: 0,
      },
      selected: true,
    };
  }

  // Fish treat
  const pos = clampToWorkArea(
    opts.petX + dir * 76 * scale,
    opts.petY - 82 * scale,
    dims.w / 2,
    dims.h,
    opts.workAreas,
  );
  return {
    state: {
      ...prevState,
      kind: 'treat',
      itemId: opts.itemId ?? null,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      angleDeg: 0,
      facing: dir,
      dragging: false,
      dragSamples: [],
      surfaceKind: null,
      surfaceWindowId: null,
      eating: false,
      // Only the fish treat starts the 10-minute timer; foods can be put out any time.
      treatCooldownSec: isFishTreat(opts.itemId) ? TREAT_COOLDOWN_SECONDS : prevState.treatCooldownSec,
    },
    selected: true,
  };
}

function attachToSurface(state: ToyState, surface: Surface, orb: OrbRectInput | null, windows: readonly WindowRect[]): void {
  state.surfaceKind = surface.kind;
  if (surface.kind === 'window' && surface.windowId !== undefined) {
    const win = windows.find((w) => w.id === surface.windowId);
    state.surfaceWindowId = surface.windowId;
    state.surfaceWinX = win ? win.x : 0;
    state.surfaceWinY = win ? win.y : surface.y;
  } else if (surface.kind === 'orb' && orb) {
    state.surfaceWindowId = null;
    state.surfaceOrbX = orb.x;
    state.surfaceOrbY = orb.y;
  } else if (surface.kind === 'prop') {
    state.surfaceWindowId = null;
    state.surfacePropId = surface.propId ?? null;
    state.surfacePropX = (surface.x1 + surface.x2) / 2;
    state.surfacePropY = surface.y;
  } else {
    state.surfaceWindowId = null;
  }
}

function computeFlickVelocity(samples: readonly ToyDragSample[], scale: number): { vx: number; vy: number } {
  if (samples.length < 2) return { vx: 0, vy: 0 };
  const first = samples[0];
  const last = samples[samples.length - 1];
  const dt = last.time - first.time;
  if (dt < 0.008) return { vx: 0, vy: 0 };
  let vx = (last.x - first.x) / dt;
  let vy = (last.y - first.y) / dt;
  const maxSpeed = MAX_FLICK_SPEED_PX * scale;
  const mag = Math.hypot(vx, vy);
  if (mag > maxSpeed && mag > 1e-4) {
    const factor = maxSpeed / mag;
    vx *= factor;
    vy *= factor;
  }
  return { vx, vy };
}

function buildToyOutput(state: ToyState, hidden: boolean, dims: ToyDimensions): ToyOutput {
  if (state.kind === 'none' || hidden) {
    return {
      kind: state.kind,
      itemId: state.itemId,
      hidden: state.kind === 'none' ? true : hidden,
      x: state.x,
      y: state.y,
      w: dims.w,
      h: dims.h,
      renderX: 0,
      renderY: 0,
      angleDeg: 0,
      facing: state.facing,
      dragging: false,
      interactive: false,
      interactiveRect: ZERO_RECT,
      surfaceKind: state.surfaceKind,
      featherSpeed: state.featherSpeed,
      treatCooldownRemainingSec: state.treatCooldownSec,
    };
  }

  let renderX: number;
  let renderY: number;
  if (state.kind === 'feather') {
    const anchor = state.dragging ? getToyRenderAnchor(state.kind, state.itemId) : [.4, .8];
    const anchorX = state.facing < 0 ? 1 - anchor[0] : anchor[0];
    renderX = Math.round(state.x - dims.w * anchorX);
    renderY = Math.round(state.y - dims.h * anchor[1]);
  } else {
    renderX = Math.round(state.x - dims.w / 2);
    renderY = Math.round(state.y - dims.h);
  }

  const interactive = state.kind === 'feather' || state.kind === 'yarn' || (state.kind === 'treat' && !state.eating);
  const interactiveRect: RectBox = interactive
    ? { x: renderX, y: renderY, w: dims.w, h: dims.h }
    : ZERO_RECT;

  return {
    kind: state.kind,
    itemId: state.itemId,
    hidden: false,
    x: state.x,
    y: state.y,
    w: dims.w,
    h: dims.h,
    renderX,
    renderY,
    angleDeg: state.angleDeg,
    facing: state.facing,
    dragging: state.dragging,
    interactive,
    interactiveRect,
    surfaceKind: state.surfaceKind,
    featherSpeed: state.featherSpeed,
    treatCooldownRemainingSec: state.treatCooldownSec,
  };
}

/** Converts `ToyState` into the read-only snapshot consumed by `stepPetBrain`. */
export function toPetToyInput(state: ToyState, output: ToyOutput): ToyBrainInput | null {
  if (state.kind === 'none' || output.hidden || (state.kind === 'feather' && !state.dragging)) return null;
  const initialBats = state.yarnInitialBats ?? (state.itemId ? initialYarnBatsFor(state.itemId, 0, 0) : INITIAL_YARN_BATS);
  const yarnInterested =
    state.kind === 'yarn' &&
    state.yarnBatsRemaining > 0 &&
    (state.yarnBatsRemaining === initialBats || state.yarnStillSec < 3.0);
  const play = state.itemId ? getToyTuning(state.kind, state.itemId).play : undefined;

  return {
    kind: state.kind,
    ...(play ? { play } : {}),
    ...(state.itemId ? { itemId: state.itemId } : {}),
    x: state.x,
    y: state.y,
    vx: state.vx,
    vy: state.vy,
    dragging: state.dragging,
    interested: state.kind === 'yarn' ? yarnInterested : true,
    restingOnSurface: state.surfaceKind !== null,
    surfaceKind: state.surfaceKind,
    surfaceWindowId: state.surfaceWindowId,
    featherSpeed: state.featherSpeed,
  };
}

function faceDragDirection(state: ToyState, cursorX: number) {
  const dx = cursorX - state.dragFacingX;
  if (Math.abs(dx) < 5) return;
  state.facing = dx < 0 ? -1 : 1;
  state.dragFacingX = cursorX;
}

/** Applies a `PetToyReaction` emitted by `stepPetBrain` to `ToyState` immediately. */
export function applyToyReaction(
  prevState: ToyState,
  reaction: PetToyReaction | null | undefined,
  scale: number = DEFAULT_DESK_PET_SCALE,
): ToyState {
  if (!reaction || prevState.kind === 'none') return prevState;
  const s = clampDeskPetScale(scale);

  if (reaction.kind === 'bat_off' && (prevState.kind === 'yarn' || prevState.kind === 'treat') && !prevState.dragging && !prevState.eating) {
    // A pet on the floor swats a toy resting on a placed item's top: a small push, then normal toy physics.
    return {
      ...prevState,
      vx: reaction.facing * (110 * s),
      vy: -90 * s,
      surfaceKind: null,
      surfaceWindowId: null,
      skipPropId: prevState.surfacePropId ?? null,
      interactSeq: (prevState.interactSeq ?? 0) + 1,
      ...(prevState.kind === 'yarn' ? { yarnBatsRemaining: Math.max(0, prevState.yarnBatsRemaining - 1), yarnStillSec: 0 } : {}),
    };
  }

  if (prevState.kind === 'yarn' && !prevState.dragging) {
    if (reaction.kind === 'nudge_yarn') {
      return {
        ...prevState,
        vx: reaction.facing * (195 * s),
        vy: prevState.surfaceKind !== null ? 0 : -40 * s,
        yarnBatsRemaining: Math.max(0, prevState.yarnBatsRemaining - 1),
        yarnStillSec: 0,
        interactSeq: (prevState.interactSeq ?? 0) + 1,
      };
    }
    if (reaction.kind === 'swat_yarn') {
      return {
        ...prevState,
        vx: reaction.facing * (340 * s),
        vy: -210 * s,
        surfaceKind: null,
        surfaceWindowId: null,
        yarnBatsRemaining: Math.max(0, prevState.yarnBatsRemaining - 1),
        yarnStillSec: 0,
        interactSeq: (prevState.interactSeq ?? 0) + 1,
      };
    }
    if (reaction.kind === 'pounce_yarn') {
      return {
        ...prevState,
        vx: reaction.facing * (280 * s),
        vy: -240 * s,
        surfaceKind: null,
        surfaceWindowId: null,
        yarnBatsRemaining: Math.max(0, prevState.yarnBatsRemaining - 1),
        yarnStillSec: 0,
        interactSeq: (prevState.interactSeq ?? 0) + 1,
      };
    }
  }

  if (prevState.kind === 'treat') {
    if (reaction.kind === 'eating_treat') {
      return {
        ...prevState,
        eating: true,
        dragging: false,
        vx: 0,
      };
    }
    if (reaction.kind === 'ate_treat') {
      return {
        ...prevState,
        kind: 'none',
        eating: false,
        dragging: false,
        surfaceKind: null,
        surfaceWindowId: null,
      };
    }
  }

  if (prevState.kind === 'feather' && reaction.kind === 'catch_feather') {
    return {
      ...prevState,
      x: prevState.x + reaction.facing * (36 * s),
    };
  }

  return prevState;
}

/**
 * Pure deterministic step for desktop pet toys (yarn ball, feather wand, fish treat).
 * Toys obey `perch.ts` surfaces (ground, un-occluded window tops, closed orb top),
 * stay in work areas and expose interactive rectangles while they can be picked up.
 */
export function stepToy(
  prevState: ToyState,
  input: ToyStepInput,
  dtSeconds: number,
): { state: ToyState; output: ToyOutput } {
  const dt = Math.min(Math.max(0, dtSeconds), 0.1);
  const scale = clampDeskPetScale(input.scale);
  const state: ToyState = {
    ...prevState,
    dragSamples: prevState.dragSamples,
    featherSamples: prevState.featherSamples,
  };
  state.time += dt;
  if (state.treatCooldownSec > 0) {
    state.treatCooldownSec = Math.max(0, state.treatCooldownSec - dt);
  }

  // Focus mode or disabled/rested puts toys away
  if (!input.enabled || input.rested || input.focusRunning) {
    state.kind = 'none';
    state.dragging = false;
    state.eating = false;
    state.surfaceKind = null;
    state.surfaceWindowId = null;
    const dims = getToyDimensions('none', scale);
    return { state, output: buildToyOutput(state, true, dims) };
  }

  if (input.petReaction) {
    const reacted = applyToyReaction(state, input.petReaction, scale);
    Object.assign(state, reacted);
  }

  const dims = getToyDimensions(state.kind, scale, input.toySize, state.itemId);
  if (state.kind === 'none') {
    return { state, output: buildToyOutput(state, true, dims) };
  }

  // Fullscreen app hides active toy like the cat
  if (input.fullscreen) {
    return { state, output: buildToyOutput(state, true, dims) };
  }

  const perchOnWindows = input.perchOnWindows !== false;
  const activeWindows = perchOnWindows ? input.windows : [];
  const areas = normalizedWorkAreas(input.workAreas);
  const halfW = dims.w / 2;
  const contactHalf = dims.w * .21;
  const fitsProp = (p: Surface) => !p.toyFit || p.x2 - p.x1 >= 2 * contactHalf;
  const propEdge = (p: Surface) => p.toyFit ? contactHalf : 0;
  function restOnPhysicalTop() {
    let best: Surface | undefined;
    let closest = 16;
    for (const top of input.propSurfaces ?? []) {
      if (!top.toyFit || !top.propId || !fitsProp(top) || state.x < top.x1 + contactHalf || state.x > top.x2 - contactHalf) continue;
      const gap = Math.abs(top.y - state.y);
      if (gap <= closest) { best = top; closest = gap; }
    }
    if (!best) return;
    state.vx = state.vy = 0;
    state.y = state.surfacePropY = best.y;
    state.surfaceKind = 'prop';
    state.surfacePropId = best.propId;
    state.surfacePropX = (best.x1 + best.x2) / 2;
  }

  // A wand is only a lure while the owner has picked it up. It falls straight down on release.
  if (state.kind === 'feather') {
    const anchor = getToyRenderAnchor(state.kind, state.itemId);
    for (const event of input.pointerEvents ?? []) {
      if (event.phase === 'down' && !state.dragging) {
        const box = buildToyOutput(state, false, dims).interactiveRect;
        if (event.x < box.x - 8 || event.x > box.x + box.w + 8 || event.y < box.y - 8 || event.y > box.y + box.h + 8) continue;
        state.dragOffsetX = state.x - event.x;
        state.dragOffsetY = state.y - event.y;
        state.dragFacingX = event.x;
        state.dragging = true;
        state.surfaceKind = null;
        state.vy = 0;
        state.featherPrevX = state.x;
        state.featherPrevY = state.y;
        continue;
      }
      if (!state.dragging) continue;
      if (event.phase === 'move') faceDragDirection(state, event.x);
      if (event.phase === 'move' || event.phase === 'up') {
        const pos = clampToWorkArea(event.x + state.dragOffsetX, event.y + state.dragOffsetY,
          dims.w * .36, dims.h * anchor[1], areas);
        state.x = pos.x;
        state.y = pos.y;
      }
      if (event.phase === 'up' || event.phase === 'cancel') {
        state.dragging = false;
        if (event.phase === 'up') restOnPhysicalTop();
      }
    }

    if (!state.dragging) {
      const top = state.surfaceKind === 'prop' && input.propSurfaces?.find(s => s.propId === state.surfacePropId && fitsProp(s));
      if (top) {
        const center = (top.x1 + top.x2) / 2;
        const edge = propEdge(top);
        state.x = Math.min(top.x2 - edge, Math.max(top.x1 + edge, state.x + center - (state.surfacePropX ?? center)));
        state.y = state.surfacePropY = top.y;
        state.surfacePropX = center;
        state.angleDeg += (62 - state.angleDeg) * (1 - Math.exp(-22 * dt));
        state.featherSamples = [];
        state.featherSpeed = 0;
        return { state, output: buildToyOutput(state, false, dims) };
      }
      const pos = clampToWorkArea(state.x, state.y, dims.w * .36, dims.h * anchor[1], areas);
      const floor = pos.workArea.y + pos.workArea.h;
      state.vy += GRAVITY_PX * dt;
      state.x = pos.x;
      state.y = Math.min(floor, pos.y + state.vy * dt);
      state.surfaceKind = state.y < floor ? null : 'ground';
      if (state.surfaceKind) state.vy = 0;
      state.angleDeg = state.angleDeg + (62 - state.angleDeg) * (1 - Math.exp(-22 * dt));
      state.featherSamples = [];
      state.featherSpeed = 0;
      return { state, output: buildToyOutput(state, false, dims) };
    }

    const dist = state.hasFeatherPrev ? Math.hypot(state.x - state.featherPrevX, state.y - state.featherPrevY) : 0;
    state.angleDeg += (Math.min(30, Math.abs(state.x - state.featherPrevX) * .45) - state.angleDeg) * (1 - Math.exp(-20 * dt));
    state.featherPrevX = state.x;
    state.featherPrevY = state.y;
    state.hasFeatherPrev = true;

    if (dt > 0) {
      const nextSamples = state.featherSamples.concat({ dt, dist });
      let dtSum = 0;
      let distSum = 0;
      for (let i = 0; i < nextSamples.length; i++) {
        dtSum += nextSamples[i].dt;
        distSum += nextSamples[i].dist;
      }
      while (nextSamples.length > 1 && dtSum - nextSamples[0].dt >= FEATHER_SPEED_WINDOW_SEC) {
        const removed = nextSamples.shift()!;
        dtSum -= removed.dt;
        distSum -= removed.dist;
      }
      state.featherSamples = nextSamples;
      state.featherSpeed = dtSum > 1e-4 ? distSum / dtSum : 0;
    }

    return { state, output: buildToyOutput(state, false, dims) };
  }

  // Draggable physics toys: yarn & treat
  // 1. Handle pointer drag / flick events
  const pointerEvents = input.pointerEvents ?? [];
  if (!state.eating && pointerEvents.length > 0) {
    for (let i = 0; i < pointerEvents.length; i++) {
      const evt = pointerEvents[i];
      if (evt.phase === 'down') {
        const pad = 8;
        const left = state.x - halfW - pad;
        const right = state.x + halfW + pad;
        const top = state.y - dims.h - pad;
        const bottom = state.y + pad;
        if (evt.x >= left && evt.x <= right && evt.y >= top && evt.y <= bottom) {
          state.dragging = true;
          state.vx = 0;
          state.vy = 0;
          state.surfaceKind = null;
          state.surfaceWindowId = null;
          state.dragOffsetX = state.x - evt.x;
          state.dragOffsetY = state.y - evt.y;
          state.dragFacingX = evt.x;
          state.dragSamples = [{ x: evt.x, y: evt.y, time: evt.time }];
          if (state.kind === 'yarn') {
            const bats = initialYarnBatsFor(state.itemId, state.time, state.x);
            state.yarnBatsRemaining = bats;
            state.yarnInitialBats = bats;
            state.yarnStillSec = 0;
          }
        }
      } else if (evt.phase === 'move' && state.dragging) {
        const pos = clampToWorkArea(
          evt.x + state.dragOffsetX,
          evt.y + state.dragOffsetY,
          halfW,
          dims.h,
          input.workAreas,
        );
        state.x = pos.x;
        state.y = pos.y;
        const cutoff = evt.time - FLICK_WINDOW_SEC;
        const kept = state.dragSamples.filter((s) => s.time >= cutoff);
        kept.push({ x: evt.x, y: evt.y, time: evt.time });
        state.dragSamples = kept;
      } else if (evt.phase === 'cancel' && state.dragging) {
        state.dragging = false;
        state.dragSamples = [];
      } else if (evt.phase === 'up' && state.dragging) {
        const pos = clampToWorkArea(
          evt.x + state.dragOffsetX,
          evt.y + state.dragOffsetY,
          halfW,
          dims.h,
          input.workAreas,
        );
        state.x = pos.x;
        state.y = pos.y;
        const cutoff = evt.time - FLICK_WINDOW_SEC;
        const kept = state.dragSamples.filter((s) => s.time >= cutoff);
        kept.push({ x: evt.x, y: evt.y, time: evt.time });
        const vel = computeFlickVelocity(kept, scale);
        if (state.kind === 'yarn') {
          state.vx = vel.vx;
          if (Math.abs(vel.vx) > 80 * scale && vel.vy > -40 * scale) {
            state.vy = -Math.min(260 * scale, Math.abs(vel.vx) * 0.25);
          } else {
            state.vy = vel.vy;
          }
          const bats = initialYarnBatsFor(state.itemId, state.time, state.x);
          state.yarnBatsRemaining = bats;
          state.yarnInitialBats = bats;
          state.yarnStillSec = 0;
        } else {
          state.vx = vel.vx * 0.45;
          state.vy = clamp(vel.vy * 0.45, -360 * scale, 360 * scale);
        }
        state.dragging = false;
        state.dragSamples = [];
        state.surfaceKind = null;
        state.surfaceWindowId = null;
        restOnPhysicalTop();
        state.interactSeq = (state.interactSeq ?? 0) + 1;
      }
    }
  }

  if (state.dragging) {
    return { state, output: buildToyOutput(state, false, dims) };
  }

  // 2. Validate & ride current resting surface (1:1 with moving window or closed orb)
  const segments = perchOnWindows
    ? visiblePerchSegments(activeWindows, input.workAreas, dims.minPerchWidth)
    : [];

  if (state.surfaceKind === 'window' && state.surfaceWindowId !== null) {
    const win = activeWindows.find((w) => w.id === state.surfaceWindowId);
    if (!win) {
      state.surfaceKind = null;
      state.surfaceWindowId = null;
    } else {
      const dx = win.x - state.surfaceWinX;
      const dy = win.y - state.surfaceWinY;
      state.x += dx;
      state.y += dy;
      state.surfaceWinX = win.x;
      state.surfaceWinY = win.y;
      const seg = segments.find(
        (s) => s.windowId === state.surfaceWindowId && state.x >= s.x1 && state.x <= s.x2,
      );
      if (!seg) {
        state.surfaceKind = null;
        state.surfaceWindowId = null;
      } else {
        state.y = seg.y;
      }
    }
  } else if (state.surfaceKind === 'orb') {
    const oSurf = orbSurface(input.orb, dims.orbSitOffsetPx);
    if (!oSurf || !input.orb) {
      state.surfaceKind = null;
    } else {
      const dx = input.orb.x - state.surfaceOrbX;
      const dy = input.orb.y - state.surfaceOrbY;
      state.x += dx;
      state.y += dy;
      state.surfaceOrbX = input.orb.x;
      state.surfaceOrbY = input.orb.y;
      if (state.x < oSurf.x1 || state.x > oSurf.x2) {
        state.surfaceKind = null;
      } else {
        state.y = oSurf.y;
      }
    }
  } else if (state.surfaceKind === 'prop') {
    // Ride a placed item's top 1:1 while it is dragged; fall when it is put away or she rolls off it.
    const top = input.propSurfaces?.find((p) => p.propId === state.surfacePropId && fitsProp(p));
    if (!top) {
      state.surfaceKind = null;
    } else {
      const cx = (top.x1 + top.x2) / 2;
      state.x += cx - (state.surfacePropX ?? cx);
      state.surfacePropX = cx;
      state.surfacePropY = top.y;
      if (state.x < top.x1 + propEdge(top) || state.x > top.x2 - propEdge(top)) state.surfaceKind = null;
      else state.y = top.y;
    }
  } else if (state.surfaceKind === 'ground') {
    const currWa = monitorAt(state.x, state.y, areas);
    if (!currWa) {
      const target = nearestWorkArea(state.x, state.y, areas);
      const minX = target.x + halfW;
      const maxX = target.x + target.w - halfW;
      state.x = clamp(state.x, minX, maxX);
      const groundY = target.y + target.h;
      if (state.y < groundY - 2) {
        state.y = Math.max(state.y, target.y + Math.min(dims.h, target.h));
        state.surfaceKind = null;
      } else {
        state.y = groundY;
      }
    } else {
      const groundY = currWa.y + currWa.h;
      if (state.y < groundY - 2) {
        state.surfaceKind = null;
      } else {
        state.y = groundY;
      }
    }
  }

  const canCrossEdgeAt = (wa: WorkAreaRect, side: 'left' | 'right', y: number, onGround: boolean): WorkAreaRect | null => {
    const nb = edgeNeighbor(wa, side, areas);
    if (!nb) return null;
    if (onGround) {
      const currGroundY = wa.y + wa.h;
      const nbGroundY = nb.y + nb.h;
      // Never roll upward onto a higher neighbour; only cross same height or fall onto lower.
      return nbGroundY >= currGroundY - 2 ? nb : null;
    }
    return y >= nb.y + Math.min(dims.h, nb.h) && y <= nb.y + nb.h ? nb : null;
  };

  // 3. Horizontal movement & edge / wall checks
  if (dt > 0 && Math.abs(state.vx) > 0) {
    const nextX = state.x + state.vx * dt;
    const currWa = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);
    const minX = currWa.x + halfW;
    const maxX = currWa.x + currWa.w - halfW;
    if (nextX >= minX && nextX <= maxX) {
      state.x = nextX;
    } else {
      const side: 'left' | 'right' = nextX > maxX ? 'right' : 'left';
      const nb = canCrossEdgeAt(currWa, side, state.y, state.surfaceKind === 'ground');
      if (nb) {
        const crossed = side === 'right' ? nextX > currWa.x + currWa.w : nextX < currWa.x;
        if (crossed) {
          state.x = side === 'right' ? Math.max(nextX, nb.x + 1) : Math.min(nextX, nb.x + nb.w - 1);
          if (state.surfaceKind === 'ground') {
            const currGroundY = currWa.y + currWa.h;
            const nbGroundY = nb.y + nb.h;
            if (nbGroundY > currGroundY + 2) {
              // Rolled onto a lower neighbour: fall cleanly without snapping y
              state.surfaceKind = null;
            } else {
              state.y = nbGroundY;
            }
          }
        } else {
          state.x = nextX;
        }
      } else {
        state.x = side === 'right' ? maxX : minX;
        state.vx = -state.vx * 0.65;
      }
    }
  } else {
    const currWa = monitorAt(state.x, state.y, areas);
    if (!currWa) {
      const clamped = clampToWorkArea(state.x, state.y, halfW, dims.h, areas);
      state.x = clamped.x;
      state.y = clamped.y;
    }
  }

  // Check if horizontal roll walked off the edge of a window or orb
  if (state.surfaceKind === 'window') {
    const seg = segments.find(
      (s) => s.windowId === state.surfaceWindowId && state.x >= s.x1 && state.x <= s.x2,
    );
    if (!seg) {
      state.surfaceKind = null;
      state.surfaceWindowId = null;
    }
  } else if (state.surfaceKind === 'orb') {
    const oSurf = orbSurface(input.orb, dims.orbSitOffsetPx);
    if (!oSurf || state.x < oSurf.x1 || state.x > oSurf.x2) {
      state.surfaceKind = null;
    }
  } else if (state.surfaceKind === 'prop') {
    const top = input.propSurfaces?.find((p) => p.propId === state.surfacePropId && fitsProp(p));
    if (!top || state.x < top.x1 + propEdge(top) || state.x > top.x2 - propEdge(top)) state.surfaceKind = null;
  }

  // 4. Friction / air drag
  if (dt > 0) {
    const damp = state.surfaceKind !== null ? getToyTuning(state.kind, state.itemId).friction : 0.4;
    state.vx *= Math.exp(-damp * dt);
    if (Math.abs(state.vx) < 8 && state.surfaceKind !== null) {
      state.vx = 0;
    }
  }

  // 5. Gravity when unsupported
  if (state.surfaceKind === null && dt > 0) {
    const prevY = state.y;
    state.vy += GRAVITY_PX * dt;
    state.y += state.vy * dt;

    const below = nearestSurfaceBelow(
      state.x,
      prevY,
      activeWindows,
      areas,
      dims.minPerchWidth,
      input.orb,
      dims.orbSitOffsetPx,
      input.propSurfaces?.length ? input.propSurfaces.filter((p) => p.propId !== state.skipPropId && fitsProp(p)).map((p) => p.toyFit ? { ...p, x1: p.x1 + contactHalf, x2: p.x2 - contactHalf } : p) : undefined,
    );

    if (state.y >= below.y) {
      state.y = below.y;
      const bounceMin = state.kind === 'yarn' ? getToyTuning(state.kind, state.itemId).minBounceSpeed * scale : 200 * scale;
      const bounceRestitution = state.kind === 'yarn' ? getToyTuning(state.kind, state.itemId).restitution : 0.25;
      if (state.vy > bounceMin) {
        state.vy = -state.vy * bounceRestitution;
      } else {
        state.vy = 0;
        attachToSurface(state, below, input.orb, activeWindows);
        if (state.skipPropId) state.skipPropId = null;
      }
    }
  }

  // Keep inside work-area union vertically and away from outer edges with no neighbour
  const currAfter = monitorAt(state.x, state.y, areas);
  if (!currAfter) {
    const clamped = clampToWorkArea(state.x, state.y, halfW, dims.h, areas);
    state.x = clamped.x;
    state.y = clamped.y;
  } else {
    const minY = currAfter.y + Math.min(dims.h, currAfter.h);
    const maxY = currAfter.y + currAfter.h;
    state.y = clamp(state.y, minY, maxY);
    if (state.x < currAfter.x + halfW && !canCrossEdgeAt(currAfter, 'left', state.y, state.surfaceKind === 'ground')) {
      state.x = currAfter.x + halfW;
    }
    if (state.x > currAfter.x + currAfter.w - halfW && !canCrossEdgeAt(currAfter, 'right', state.y, state.surfaceKind === 'ground')) {
      state.x = currAfter.x + currAfter.w - halfW;
    }
  }

  // 6. Spin yarn ball proportionally to rolling distance
  if (state.kind === 'yarn' && getToyTuning(state.kind, state.itemId).spin === 'rock') {
    state.angleDeg = Math.sin(state.time * 7) * 8 * Math.min(1, Math.abs(state.vx) / (100 * scale));
  } else if (state.kind === 'yarn' && dt > 0 && Math.abs(state.vx) > 0.5 && dims.radius > 1) {
    const degDelta = ((state.vx * dt) / dims.radius) * (180 / Math.PI);
    state.angleDeg = (state.angleDeg + degDelta) % 360;
  }

  // 7. Track stillness so cat settles after playing with yarn, and spontaneously re-notices after ~45s
  if (state.kind === 'yarn') {
    if (Math.abs(state.vx) < 10 && state.surfaceKind !== null) {
      state.yarnStillSec += dt;
      if (state.yarnStillSec >= 45) {
        const fullBats = getToyTuning(state.kind, state.itemId).bats ?? 5;
        const bats = Math.max(2, Math.floor(fullBats / 2));
        state.yarnBatsRemaining = bats;
        state.yarnInitialBats = bats;
        state.yarnStillSec = 0;
      }
    } else {
      state.yarnStillSec = 0;
    }
  }

  return { state, output: buildToyOutput(state, false, dims) };
}
