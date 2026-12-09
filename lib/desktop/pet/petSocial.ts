import { CLIP_DURATIONS_SEC, getCatDimensions, type PetApproachHint, type PetBrainState, type PetClipName, type PetFxEvent, type PetGait, type PetPeerSnapshot, type PetYawMode, type PropFxKind, type ToyBrainInput } from './petBrain';
import { normalizedWorkAreas, visiblePerchSegments, type WorkAreaRect, type WindowRect } from './perch';
import type { DeskPetSettings } from './settings';
import type { PetBedInput } from './beds';
import type { PetPropInput } from './placedProps';
import { isBoxPropId, isPlacePropId } from './petItems';
import { perchSpot } from './propPlay';
import { getPetKind, PET_KINDS } from './petKinds';
import { HUNGRY, LOW_ENERGY, needsEnabled } from './petNeeds';

export const SOCIAL_KINDS = ['greet', 'sniff', 'chase', 'play_fight', 'groom_buddy', 'nap_together', 'follow_leader', 'ambush', 'toy_squabble', 'nuzzle', 'nap_watch', 'nap_boop', 'nap_play'] as const;
export type SocialKind = typeof SOCIAL_KINDS[number];
/** Picker weights by kind (not by position, so new kinds cannot silently get NaN). */
const SOCIAL_WEIGHTS: Readonly<Record<SocialKind, number>> = {
  greet: 3, sniff: 2, chase: 2, play_fight: 2, groom_buddy: 1, follow_leader: 2, ambush: 1, nuzzle: 1,
  // A toy in play is the obvious thing to share when it is available.
  toy_squabble: 6,
  // Beside a sleeper (S1): napping too is the most likely, never the only choice.
  nap_together: 3, nap_watch: 2, nap_boop: 2, nap_play: 1,
};
/** Partner-sleeping kinds: the sleeper is the passive `b`. */
const SLEEPER_KINDS: readonly SocialKind[] = ['nap_together', 'nap_watch', 'nap_boop', 'nap_play'];
export const ITEM_GAME_KINDS = ['tunnel_ambush', 'mushroom_king', 'ball_pass', 'arch_photo'] as const;
export type ItemGameKind = typeof ITEM_GAME_KINDS[number];
export type SocialPlayKind = SocialKind | ItemGameKind;
export const ALL_SOCIAL_KINDS: readonly SocialPlayKind[] = [...SOCIAL_KINDS, ...ITEM_GAME_KINDS];

export type SocialAction =
  | { do: 'go_to'; x: number; gait?: PetGait; y?: number; inPropId?: string; propFx?: { id: string; kind: PropFxKind } }
  | { do: 'face'; facing: -1 | 1 }
  | {
    do: 'play';
    clip: PetClipName;
    loop?: boolean;
    sec?: number;
    x?: number;
    y?: number;
    arcY?: number;
    yaw?: PetYawMode;
    inPropId?: string;
    propFx?: { id: string; kind: PropFxKind };
    landPropFx?: { id: string; kind: PropFxKind };
    fx?: PetFxEvent['kind'];
    toySwatFacing?: -1 | 1;
    triggerCamera?: { id: string; x: number; y: number };
  }
  | { do: 'wait'; y?: number; inPropId?: string; yaw?: PetYawMode };
export interface SocialDirective {
  token: string;
  action: SocialAction;
  /** Nap joins may begin while Rest is already on; switching Rest on still aborts. */
  allowRested?: boolean;
  /** Item currently leased by this social item game, if any. */
  propId?: string;
}
export interface SocialSnapshot extends PetPeerSnapshot {
  /** Render scale and measured extents already scaled into CSS pixels. */
  scale: number;
  profileFrontPx: number;
  profileBackPx: number;
  grounded: boolean;
  surface: { id: string | number | null; y: number; x1: number; x2: number } | null;
  held: boolean;
  petted: boolean;
  hidden: boolean;
  goalWalk: boolean;
  gait: PetGait;
  walkTargetX: number;
  socialToken?: string;
  socialBeatDone?: string;
  /** Kind of the travel goal she is on (S1 approach bookkeeping). */
  goalKind?: string | null;
  /** Last approach token the brain accepted. */
  approachToken?: string;
  /** N1: energy is low (only read while Needs is on). Absent = false. */
  sleepy?: boolean;
}

/** N1: low-energy pets keep to calm, cuddly interactions and decline play (Needs on only). */
const CALM_KINDS: readonly string[] = ['greet', 'sniff', 'nuzzle', 'groom_buddy', 'nap_together', 'nap_watch'];
function tired(p: SocialSnapshot, input: SocialInput): boolean {
  return !!p.sleepy && needsEnabled(input.settings);
}
interface Beat {
  a: SocialAction;
  b: SocialAction;
  toyOwner?: 'a' | 'b';
  ballApproach?: { role: 'a' | 'b'; dir: -1 | 1 };
}
export interface SocialInteraction {
  id: string;
  kind: SocialPlayKind;
  a: string;
  b: string;
  beats: Beat[];
  beat: number;
  elapsed: number;
  timeout: number;
  propId?: string;
  passive?: 'a' | 'b';
  wakeDelay?: number;
  wakeAt?: number;
  /** Started on a window top: its left end then. Beat targets are absolute, so a dragged window ends the play. */
  surfaceX1?: number;
}
/** One pet walking (or hopping) over to another so the picker can start something (S1). */
export interface SocialApproach {
  id: string;
  mover: string;
  target: string;
  elapsed: number;
  accepted: boolean;
  /** The partner has the toy: the mover heads for the toy instead of the pet. */
  toy: boolean;
}
export interface SocialState {
  seed: number;
  serial: number;
  lastModes: Record<string, SocialSnapshot['mode']>;
  cooldowns: Record<string, number>;
  active: SocialInteraction[];
  started: number;
  completed: number;
  cancelled: number;
  itemGameCounts?: Partial<Record<ItemGameKind, number>>;
  approaches?: SocialApproach[];
  approachSerial?: number;
  /** Per pair: seconds before another approach may start after one failed. */
  approachCooldowns?: Record<string, number>;
  /** Per pair: seconds during which an arrived approach skips the opportunity gate. */
  primed?: Record<string, number>;
  approachesStarted?: number;
  approachesArrived?: number;
}
export interface SocialInput {
  pets: readonly SocialSnapshot[];
  settings: DeskPetSettings;
  toy?: ToyBrainInput | null;
  toyOwnerId?: string | null;
  props?: readonly PetPropInput[];
  fullscreen?: boolean;
  focusJustCompleted?: boolean;
  focusRunning?: boolean;
  force?: SocialPlayKind | null;
}
/** A seeded RNG is an explicit dependency; no global randomness or clock. */
export type SocialRng = (seed: number) => { seed: number; value: number };
export const socialRng: SocialRng = (seed) => {
  const next = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return { seed: next, value: next / 0x100000000 };
};
export function createSocialState(seed = 0x5ec1a1): SocialState {
  return { seed, serial: 0, lastModes: {}, cooldowns: {}, active: [], started: 0, completed: 0, cancelled: 0 };
}
/** Contact uses directional posed clip reaches, never the pointer hitbox.
 * Subtract four scale-1 pixels for gentle silhouette contact; shared-distance
 * swapped roles use their larger envelope. See measurePairContact.mjs for the gate. */
export function socialGap(a: SocialSnapshot, b: SocialSnapshot, kind: SocialKind = 'greet', side: -1 | 1 = a.x <= b.x ? 1 : -1): number {
  const overlap = 4 * (a.scale + b.scale) / 2;
  const front = (p: SocialSnapshot, clip: keyof typeof PET_KINDS['doro']['profileClipFrontPx'], facing: -1 | 1 = p === a ? side : side === 1 ? -1 : 1) =>
    getPetKind(p.kind).profileClipFrontPx[clip][facing === 1 ? 'right' : 'left'] * p.scale;
  if (kind === 'play_fight') {
    // The old stand-off leaves about 20–37 px beyond the measured swat reach;
    // 1.6 × boop contact would leave over 130 px for the mixed pair.
    return (a.hitW + b.hitW) / 2 + 8;
  }
  if (kind === 'follow_leader') return a.profileBackPx + front(b, 'idle', a.facing) + 8 * (a.scale + b.scale) / 2;
  if (kind === 'nap_together') {
    const joiner = getPetKind(a.kind).sleepProfileFrontPx[side === 1 ? 'right' : 'left'] * a.scale;
    const sleeper = getPetKind(b.kind).sleepQuarterPx[b.facing === 1 ? 'right' : 'left'];
    return joiner + sleeper[b.facing === side ? 'back' : 'front'] * b.scale - overlap;
  }
  if (kind === 'nap_watch' || kind === 'nap_boop') {
    // Awake joiner (idle reach) beside the measured sleeping silhouette. A boop
    // reaches into gentle contact; a watcher sits a few pixels short of it.
    const sleeper = getPetKind(b.kind).sleepQuarterPx[b.facing === 1 ? 'right' : 'left'];
    const base = front(a, 'idle', side) + sleeper[b.facing === side ? 'back' : 'front'] * b.scale;
    return kind === 'nap_boop' ? base - overlap : base + 12 * (a.scale + b.scale) / 2;
  }
  if (kind === 'greet') return front(a, 'social_nose_touch') + front(b, 'social_nose_touch') - overlap;
  if (kind === 'nuzzle') return Math.max(front(a, 'social_cheek_rub') + front(b, 'social_receive'), front(a, 'social_receive') + front(b, 'social_cheek_rub')) - overlap;
  if (kind === 'groom_buddy') return front(a, 'social_groom_other') + front(b, 'social_receive') - overlap;
  if (kind === 'sniff') return Math.max(front(a, 'social_sniff') + front(b, 'idle'), front(a, 'idle') + front(b, 'social_sniff')) - overlap;
  if (kind === 'toy_squabble') return front(a, 'idle') + front(b, 'idle') - overlap;
  return a.profileFrontPx + b.profileFrontPx - overlap;
}
const wait: SocialAction = { do: 'wait' };
const face = (facing: -1 | 1): SocialAction => ({ do: 'face', facing });
const go = (x: number, gait?: PetGait): SocialAction => ({ do: 'go_to', x, gait });
const play = (clip: PetClipName, sec?: number): SocialAction => ({ do: 'play', clip, loop: sec !== undefined, sec });
// There is no sit clip in the manifest. This is also M1's seated idle.
const sit = (sec = 0.7): SocialAction => play('idle', sec);
const sleeping = (p: SocialSnapshot) => ['sleep', 'lie_down', 'nap'].includes(p.mode) || (p.bedId !== null && p.mode === 'orb_nap');
const interruptible = (p: SocialSnapshot) => !p.goalWalk && !p.bedId && (['ground_idle', 'sit', 'look_around', 'groom', 'scratch_ear', 'ground_walk'].includes(p.mode) ||
  // S1: two pets sharing a window top can play there (scripts clamp to the surface).
  (['perch_sit', 'perch_walk'].includes(p.mode) && p.surface !== null && p.surface.id !== null));
/** Toy play keeps a pet in chase/watch modes; those may still join a toy game. */
const toyReady = (p: SocialSnapshot) => interruptible(p) || (!p.goalWalk && !p.bedId && (p.mode === 'watch_cursor' || p.mode === 'chase'));
/** A sleeper on the floor or on a shared window top can have company. */
const restSurface = (p: SocialSnapshot) => p.grounded || (p.surface !== null && p.surface.id !== null);
export function sameSocialSurface(a: SocialSnapshot, b: SocialSnapshot): boolean {
  return !!a.surface && !!b.surface && a.surface.id === b.surface.id && Math.abs(a.surface.y - b.surface.y) <= 8 &&
    ((a.grounded && b.grounded) || a.surface.id !== null) && Math.min(a.surface.x2, b.surface.x2) - Math.max(a.surface.x1, b.surface.x1) >= socialGap(a, b);
}
const pairKey = (a: string, b: string) => JSON.stringify([a, b].sort());

/** Build the previous-frame public snapshot in the layer and in headless simulations. */
export function socialSnapshot(id: string, kind: SocialSnapshot['kind'], s: PetBrainState, scale: number, areas: readonly WorkAreaRect[], windows: readonly WindowRect[], beds: readonly PetBedInput[] = []): SocialSnapshot {
  const dims = getCatDimensions(scale, kind);
  const bedId = s.inBedId ?? s.hopTargetBedId ?? s.hopFromBedId ?? (s.goal?.kind === 'bed' ? s.goal.bedId ?? null : null);
  const bed = beds.find((b) => b.id === s.inBedId);
  const floorY = bed?.y ?? s.y;
  const normAreas = normalizedWorkAreas(areas);
  const wa = normAreas.find((a) => s.x >= a.x && s.x <= a.x + a.w && Math.abs(a.y + a.h - floorY) <= 8)
    ?? (s.mode === 'social' && s.socialPropId
      ? normAreas.find((a) => s.x >= a.x && s.x <= a.x + a.w && s.y >= a.y && s.y <= a.y + a.h + 8)
      : undefined);
  const airborne = ['fall', 'hop_up', 'held', 'pounce'].includes(s.mode) || s.perchedOnOrb;
  const seg = s.perchedWindowId === null ? undefined : visiblePerchSegments(windows, areas, dims.perchMinWidth).find((p) => p.windowId === s.perchedWindowId && s.x >= p.x1 && s.x <= p.x2);
  const surface = !airborne && seg ? { id: seg.windowId, y: seg.y, x1: seg.x1 + dims.hitHalfW, x2: seg.x2 - dims.hitHalfW }
    : !airborne && wa ? { id: null, y: wa.y + wa.h, x1: wa.x + dims.hitHalfW, x2: wa.x + wa.w - dims.hitHalfW } : null;
  const activePropId = s.propVisit?.id ?? s.socialPropId ?? (isPlacePropId(s.inBedId) ? s.inBedId : undefined) ?? (isPlacePropId(s.hopTargetBedId) ? s.hopTargetBedId : undefined);
  const ambientDestination = s.goal ? undefined
    : s.mode === 'ground_walk' || s.mode === 'perch_walk' ? { x: s.walkTargetX, y: s.walkTargetY ?? s.y }
    : s.mode === 'hop_up' && s.hopTargetWindowId !== null ? { x: s.hopTargetX, y: s.hopTargetY }
    : undefined;
  return { ...(activePropId ? { propId: activePropId } : {}), id, kind, x: s.x, y: s.y, facing: s.facing, mode: s.mode, bedId, hitW: dims.hitW, hitH: dims.hitH,
    ...(ambientDestination ? { ambientDestination } : {}),
    scale: dims.scale, profileFrontPx: getPetKind(kind).profileFrontPx * dims.scale, profileBackPx: getPetKind(kind).profileBackPx * dims.scale,
    grounded: !!wa && !airborne && s.perchedWindowId === null, surface, held: s.mode === 'held', petted: s.mode === 'petted', hidden: s.mode === 'hidden',
    goalWalk: !!s.goal, gait: s.gait, walkTargetX: s.walkTargetX, socialToken: s.socialToken, socialBeatDone: s.socialBeatDone,
    goalKind: s.goal?.kind ?? null, ...(s.approachToken !== undefined ? { approachToken: s.approachToken } : {}),
    ...(s.energy < LOW_ENERGY ? { sleepy: true } : {}),
    ...(s.foodDeclined && s.fullness >= HUNGRY ? { ignoresFood: true } : {}),
    ...(s.fullness < HUNGRY ? { hungry: true } : {}) };
}

function findItemGameProp(
  kind: ItemGameKind,
  a: SocialSnapshot,
  b: SocialSnapshot,
  input: SocialInput,
): PetPropInput | null {
  if (!a.grounded || !b.grounded || !a.surface || !b.surface) return null;
  const behaviour = kind === 'tunnel_ambush' ? 'tunnel' : kind === 'mushroom_king' ? 'perch' : kind === 'arch_photo' ? 'pose' : null;
  if (!behaviour || !input.props?.length) return null;
  const prop = input.props.find((p) =>
    p.behaviour === behaviour &&
    !(behaviour === 'tunnel' && isBoxPropId(p.id)) &&
    !p.on &&
    // An occupied top (items on it, no pet-sized gap) is not a hill to be king of (I5).
    (behaviour !== 'perch' || perchSpot(p, Math.max(a.hitW, b.hitW)) !== null) &&
    Math.abs(p.y - a.surface!.y) <= 12 &&
    Math.abs(p.x - a.x) <= 1200 &&
    Math.abs(p.x - b.x) <= 1200 &&
    input.pets.every((pet) => pet.id === a.id || pet.id === b.id || pet.propId !== p.id),
  );
  return prop ?? null;
}

function canStartItemGame(kind: ItemGameKind, a: SocialSnapshot, b: SocialSnapshot, input: SocialInput): boolean {
  if (tired(a, input) || tired(b, input)) return false;
  if (!sameSocialSurface(a, b) || !a.grounded || !b.grounded || Math.abs(a.x - b.x) > 700 || [a, b].some((p) => p.held || p.petted || p.hidden)) return false;
  if (input.settings.rested) return false;
  const lo = Math.max(a.surface!.x1, b.surface!.x1), hi = Math.min(a.surface!.x2, b.surface!.x2);
  const s = (a.scale + b.scale) / 2;
  if (kind === 'ball_pass') {
    const ballReady = (p: SocialSnapshot) => interruptible(p) || (!p.goalWalk && !p.bedId && (p.mode === 'watch_cursor' || p.mode === 'chase'));
    return ballReady(a) && ballReady(b) &&
      !!input.toy && input.toy.kind === 'yarn' && input.toy.play === 'dribble' && !input.toy.dragging &&
      (input.toy.surfaceKind === 'ground' || input.toy.surfaceKind === null) &&
      Math.abs(input.toy.y - a.surface!.y) <= 48 * s && (hi - lo) >= 220 * s;
  }
  if (!interruptible(a) || !interruptible(b)) return false;
  const prop = findItemGameProp(kind, a, b, input);
  if (!prop) return false;
  if (kind === 'tunnel_ambush') return (hi - lo) >= prop.halfW * 2 + 100 * s;
  return true;
}

function itemGameScript(
  kind: ItemGameKind,
  a: SocialSnapshot,
  b: SocialSnapshot,
  input: SocialInput,
  random: () => number,
): { beats: Beat[]; propId?: string } {
  const beats: Beat[] = [];
  const add = (aa: SocialAction, bb: SocialAction, extra?: Partial<Pick<Beat, 'toyOwner' | 'ballApproach'>>) =>
    beats.push({ a: aa, b: bb, ...extra });
  const lo = Math.max(a.surface!.x1, b.surface!.x1), hi = Math.min(a.surface!.x2, b.surface!.x2);
  const clamp = (x: number) => Math.max(lo, Math.min(hi, x));
  const s = (a.scale + b.scale) / 2;
  const floorY = a.surface!.y;

  if (kind === 'tunnel_ambush') {
    const tunnel = findItemGameProp(kind, a, b, input)!;
    const dir1: -1 | 1 = a.x <= tunnel.x ? 1 : -1;
    const round = (swap: boolean, dir: -1 | 1) => {
      const both = (runner: SocialAction, ambusher: SocialAction) => swap ? add(ambusher, runner) : add(runner, ambusher);
      const entryX = clamp(tunnel.x - dir * (tunnel.halfW + 40 * s));
      const exitX = clamp(tunnel.x + dir * (tunnel.halfW + 24 * s));
      const ambushWaitX = clamp(tunnel.x + dir * (tunnel.halfW + 104 * s));
      const ambushLandX = clamp(exitX + dir * Math.max(40 * s, socialGap(a, b, 'ambush') * 0.55));
      both(go(entryX, 'trot'), go(ambushWaitX, 'trot'));
      both(face(dir), face(dir === 1 ? -1 : 1));
      both(
        { do: 'go_to', x: exitX, gait: 'run', y: tunnel.feetY, inPropId: tunnel.id, propFx: { id: tunnel.id, kind: 'wobble' } },
        { do: 'play', clip: 'crouch_wiggle', loop: true, sec: 0.7 },
      );
      both(
        { do: 'play', clip: 'social_startle_jump', y: floorY },
        { do: 'play', clip: 'pounce', x: ambushLandX, y: floorY },
      );
      both(play('happy_hop'), play('happy_hop'));
    };
    round(false, dir1);
    round(true, dir1 === 1 ? -1 : 1);
    return { beats, propId: tunnel.id };
  }

  if (kind === 'mushroom_king') {
    const mush = findItemGameProp(kind, a, b, input)!;
    const sideA: -1 | 1 = a.x <= mush.x ? -1 : 1;
    const sideB: -1 | 1 = sideA === -1 ? 1 : -1;
    const floorA = clamp(mush.x + sideA * (mush.halfW + 34 * s));
    const floorB = clamp(mush.x + sideB * (mush.halfW + 34 * s));
    const jumpAtX = clamp(mush.x + sideB * (mush.halfW + 14 * s));

    add(go(floorA, 'trot'), go(floorB, 'trot'));
    add(face(sideA === -1 ? 1 : -1), face(sideB === -1 ? 1 : -1));
    // A hops onto top
    add(
      { do: 'play', clip: 'jump_up', x: mush.x, y: mush.feetY, arcY: 48 * s, inPropId: mush.id, landPropFx: { id: mush.id, kind: 'squash' } },
      wait,
    );
    add(face(sideB), face(sideB === -1 ? 1 : -1));
    // B jumps up at it from the floor, A boops down at B
    add(
      { do: 'play', clip: 'boop', y: mush.feetY, inPropId: mush.id },
      { do: 'play', clip: 'jump_up', x: jumpAtX, y: floorY, arcY: 56 * s },
    );
    // B flops; A watches from top
    add(
      { do: 'play', clip: 'idle', loop: true, sec: CLIP_DURATIONS_SEC.flop, y: mush.feetY, inPropId: mush.id, yaw: 'three_quarter' },
      play('flop'),
    );
    // B gets up, A hops down
    add(
      { do: 'play', clip: 'hop_down', x: floorA, y: floorY, arcY: 28 * s, propFx: { id: mush.id, kind: 'squash' } },
      play('stand_up'),
    );
    // B takes the top
    add(
      face(sideA === -1 ? 1 : -1),
      { do: 'play', clip: 'jump_up', x: mush.x, y: mush.feetY, arcY: 48 * s, inPropId: mush.id, landPropFx: { id: mush.id, kind: 'squash' } },
    );
    add(
      play('happy_hop'),
      { do: 'play', clip: 'happy_hop', y: mush.feetY, inPropId: mush.id, yaw: 'three_quarter' },
    );
    // B hops down cleanly at the end of the game
    add(
      wait,
      { do: 'play', clip: 'hop_down', x: floorB, y: floorY, arcY: 28 * s, propFx: { id: mush.id, kind: 'squash' } },
    );
    return { beats, propId: mush.id };
  }

  if (kind === 'ball_pass') {
    const toyX = input.toy?.x ?? (a.x + b.x) / 2;
    const halfSpan = Math.min(135 * s, (hi - lo) * 0.42);
    const center = clamp(Math.max(lo + halfSpan, Math.min(hi - halfSpan, toyX)));
    const aLeft = a.x <= b.x;
    const posA = clamp(center + (aLeft ? -halfSpan : halfSpan));
    const posB = clamp(center + (aLeft ? halfSpan : -halfSpan));
    const dirA: -1 | 1 = posB >= posA ? 1 : -1;
    const dirB: -1 | 1 = dirA === 1 ? -1 : 1;
    const passes = 3 + Math.floor(random() * 3); // 3-5 passes

    add(go(posA, 'trot'), go(posB, 'trot'));
    add(face(dirA), face(dirB));
    for (let p = 0; p < passes; p++) {
      const kicker: 'a' | 'b' = p % 2 === 0 ? 'a' : 'b';
      const dir = kicker === 'a' ? dirA : dirB;
      const oppDir: -1 | 1 = dir === 1 ? -1 : 1;
      const apprX = clamp(toyX - dir * 24 * s);
      if (kicker === 'a') {
        add(go(apprX, 'trot'), face(oppDir), { ballApproach: { role: 'a', dir } });
        add(face(dir), face(oppDir));
        add({ do: 'play', clip: 'swat', toySwatFacing: dir }, wait, { toyOwner: 'a' });
      } else {
        add(face(oppDir), go(apprX, 'trot'), { ballApproach: { role: 'b', dir } });
        add(face(oppDir), face(dir));
        add(wait, { do: 'play', clip: 'swat', toySwatFacing: dir }, { toyOwner: 'b' });
      }
      add(play('idle', 0.85), play('idle', 0.85));
    }
    add(play('happy_hop'), play('happy_hop'));
    return { beats };
  }

  // arch_photo
  const arch = findItemGameProp(kind, a, b, input)!;
  const offset = Math.max(24 * s, Math.min(arch.innerHalfW * 0.52, 68 * s));
  const aLeft = a.x <= b.x;
  const spotA = clamp(arch.x + (aLeft ? -offset : offset));
  const spotB = clamp(arch.x + (aLeft ? offset : -offset));
  const cam = input.props?.find((p) => p.behaviour === 'camera');

  add(go(spotA, 'trot'), go(spotB, 'trot'));
  add(face(aLeft ? 1 : -1), face(aLeft ? -1 : 1));
  add({ do: 'play', clip: 'sit_down', yaw: 'three_quarter' }, { do: 'play', clip: 'sit_down', yaw: 'three_quarter' });
  if (cam) {
    add(
      { do: 'play', clip: 'idle', loop: true, sec: 1.0, yaw: 'three_quarter' },
      { do: 'play', clip: 'idle', loop: true, sec: 1.0, yaw: 'three_quarter' },
    );
    add(
      {
        do: 'play',
        clip: 'idle',
        loop: true,
        sec: 2.5,
        yaw: 'three_quarter',
        triggerCamera: { id: cam.id, x: cam.x, y: cam.y - 36 * s },
        propFx: { id: cam.id, kind: 'flash' },
        fx: 'sparkle',
      },
      { do: 'play', clip: 'idle', loop: true, sec: 2.5, yaw: 'three_quarter', fx: 'sparkle' },
    );
  } else {
    add(
      { do: 'play', clip: 'idle', loop: true, sec: 3.5, yaw: 'three_quarter' },
      { do: 'play', clip: 'idle', loop: true, sec: 3.5, yaw: 'three_quarter' },
    );
  }
  add({ do: 'play', clip: 'stand_up', yaw: 'three_quarter' }, { do: 'play', clip: 'stand_up', yaw: 'three_quarter' });
  return { beats, propId: arch.id };
}

function canStart(kind: SocialKind, a: SocialSnapshot, b: SocialSnapshot, input: SocialInput, wanderStarts: ReadonlySet<string>): boolean {
  if (!sameSocialSurface(a, b) || Math.abs(a.x - b.x) > 700 || [a, b].some((p) => p.held || p.petted || p.hidden)) return false;
  if ((tired(a, input) || tired(b, input)) && !CALM_KINDS.includes(kind)) return false;
  if (kind === 'nap_together') return interruptible(a) && sleeping(b) && restSurface(b);
  if (input.settings.rested) return false;
  if (SLEEPER_KINDS.includes(kind)) return interruptible(a) && sleeping(b) && restSurface(b) && !(kind === 'nap_play' && input.settings.quiet) &&
    (kind !== 'nap_play' || Math.min(a.surface!.x2, b.surface!.x2) - Math.max(a.surface!.x1, b.surface!.x1) >= socialGap(a, b) + 3 * Math.max(a.hitW, b.hitW));
  if (kind === 'toy_squabble') return toyReady(a) && toyReady(b) && !!input.toy && !input.toy.dragging && input.toyOwnerId === b.id && Math.abs(a.x - b.x) <= 400 &&
    input.toy.surfaceKind === (a.surface?.id === null ? 'ground' : 'window') && input.toy.surfaceWindowId === a.surface?.id && Math.abs(input.toy.y - a.surface.y) <= 8;
  if (!interruptible(a) || !interruptible(b)) return false;
  if (kind === 'follow_leader') return a.mode === 'ground_walk' && wanderStarts.has(a.id) && a.x - a.facing * socialGap(a, b, kind) >= Math.max(a.surface!.x1, b.surface!.x1) && a.x - a.facing * socialGap(a, b, kind) <= Math.min(a.surface!.x2, b.surface!.x2);
  if (kind === 'ambush') {
    const behind = b.x - b.facing * socialGap(a, b);
    return (a.x - b.x) * b.facing < 0 && behind >= Math.max(a.surface!.x1, b.surface!.x1) && behind <= Math.min(a.surface!.x2, b.surface!.x2);
  }
  if (kind === 'play_fight') return Math.min(a.surface!.x2, b.surface!.x2) - Math.max(a.surface!.x1, b.surface!.x1) >= socialGap(a, b, kind);
  if (kind === 'chase') {
    const lo = Math.max(a.surface!.x1, b.surface!.x1), hi = Math.min(a.surface!.x2, b.surface!.x2);
    return Math.max(hi - b.x, b.x - lo) >= 250 && hi - lo >= socialGap(a, b) + 250;
  }
  return true;
}

function script(kind: SocialKind, a: SocialSnapshot, b: SocialSnapshot, random: () => number, toyX?: number): Beat[] {
  const beats: Beat[] = [];
  const add = (aa: SocialAction, bb: SocialAction, toyOwner?: Beat['toyOwner']) => beats.push({ a: aa, b: bb, toyOwner });
  let sign: -1 | 1 = a.x <= b.x ? 1 : -1;
  let gap = socialGap(a, b, kind, sign);
  const lo = Math.max(a.surface!.x1, b.surface!.x1), hi = Math.min(a.surface!.x2, b.surface!.x2);
  const clamp = (x: number) => Math.max(lo, Math.min(hi, x));
  if (['sniff', 'groom_buddy', 'nap_together', 'toy_squabble', 'nap_watch', 'nap_boop'].includes(kind) && (b.x - sign * gap < lo || b.x - sign * gap > hi)) {
    sign = sign === 1 ? -1 : 1;
    gap = socialGap(a, b, kind, sign);
  }
  const nearB = clamp(b.x - sign * gap);
  const meet = () => {
    const mid = Math.max(lo + gap / 2, Math.min(hi - gap / 2, (a.x + b.x) / 2));
    add(go(mid - sign * gap / 2), go(mid + sign * gap / 2));
    add(face(sign), face(sign === 1 ? -1 : 1));
  };
  const seated = () => { add(play('sit_down'), play('sit_down')); add(sit(), sit()); };
  const beside = () => { add(go(nearB), wait); add(face(sign), face(sign === 1 ? -1 : 1)); };
  switch (kind) {
    case 'greet': meet(); add(play('social_nose_touch'), play('social_nose_touch')); add(play('happy_hop'), play('happy_hop')); break;
    case 'sniff':
      add(wait, play('sit_down')); add(go(nearB), sit()); add(face(sign), sit()); add(play('social_sniff', 1.5), sit(1.5));
      add(wait, face(sign === 1 ? -1 : 1)); add(sit(1.5), play('social_sniff', 1.5)); seated(); break;
    case 'chase': {
      const mid = Math.max(lo + gap / 2 + (sign < 0 ? 250 : 0), Math.min(hi - gap / 2 - (sign > 0 ? 250 : 0), (a.x + b.x) / 2));
      add(go(mid - sign * gap / 2), go(mid + sign * gap / 2));
      add(face(sign), face(sign === 1 ? -1 : 1));
      const lap = (swap: boolean, startB: number, direction: -1 | 1) => {
        const end = clamp(startB + direction * (250 + random() * 200));
        const landing = end - direction * gap;
        const stop = end - direction * Math.max(gap, 1.45 * Math.max(a.hitW, b.hitW));
        const both = (aa: SocialAction, bb: SocialAction) => swap ? add(bb, aa) : add(aa, bb);
        both(face(direction), wait); both(play('crouch_wiggle'), wait); both(wait, face(direction));
        // The runner takes a short lead, then both run. The pursuer stops within 1.5 body widths.
        both(wait, go(clamp(startB + direction * 80), 'run'));
        both(go(stop, 'run'), go(end, 'run'));
        both({ do: 'play', clip: 'pounce', x: landing }, play('flop'));
        both(play('happy_hop'), wait);
        return landing;
      };
      const startB = mid + sign * gap / 2;
      const direction = sign;
      const landing = lap(false, startB, direction);
      if (random() < 0.5) lap(true, landing, direction === 1 ? -1 : 1);
      break;
    }
    case 'play_fight': {
      meet(); add(play('crouch_wiggle'), play('crouch_wiggle'));
      const swats = 3 + Math.floor(random() * 3);
      for (let i = 0; i < swats; i++) add(i % 2 ? wait : play('swat'), i % 2 ? play('swat') : wait);
      const aWins = random() < 0.5; add(play(aWins ? 'happy_hop' : 'social_play_roll'), play(aWins ? 'social_play_roll' : 'happy_hop')); break;
    }
    case 'groom_buddy':
      add(wait, play('sit_down')); add(go(nearB), sit()); add(face(sign), sit());
      add(wait, face(sign === 1 ? -1 : 1));
      for (let n = 1 + Math.floor(random() * 2); n > 0; n--) add(play('social_groom_other', CLIP_DURATIONS_SEC.groom), play('social_receive', CLIP_DURATIONS_SEC.groom));
      seated(); break;
    case 'nap_together': beside(); add(play('lie_down'), wait); add(play('sleep', Infinity), wait); add(play('wake_up'), wait); break;
    case 'follow_leader': add(wait, go(a.x - a.facing * gap, a.gait)); add(wait, go(a.x - a.facing * gap, a.gait)); add(wait, play('sit_down')); add(wait, sit()); break;
    case 'ambush':
      add(face(sign), wait); add(play('crouch_wiggle'), wait); add({ do: 'play', clip: 'pounce', x: nearB }, wait);
      add(wait, play('social_startle_jump')); add(face(sign), face(sign === 1 ? -1 : 1)); add(play('happy_hop'), play('happy_hop')); break;
    case 'toy_squabble':
      beside(); add(face((toyX ?? b.x) >= nearB ? 1 : -1), wait); add(play('crouch_wiggle'), wait); add(play('swat'), play('sit_down'));
      add(sit(3 + random() * 3), sit(3 + random() * 3), 'a');
      if (random() < 0.5) { add(wait, face((toyX ?? a.x) >= b.x ? 1 : -1)); add(wait, play('crouch_wiggle')); add(play('sit_down'), play('swat')); add(sit(), sit(), 'b'); }
      break;
    case 'nuzzle': meet(); add(play('social_cheek_rub'), play('social_receive')); add(play('social_receive'), play('social_cheek_rub')); seated(); break;
    // S1 sleeper company. The sleeper (b) is passive throughout and keeps sleeping.
    case 'nap_watch':
      beside(); add(play('sit_down'), wait); add(sit(3 + random() * 3), wait);
      add(play('look_around'), wait); add(sit(2 + random() * 3), wait); add(play('stand_up'), wait); break;
    case 'nap_boop':
      beside(); add(play('boop'), wait); add(play('sit_down'), wait); add(sit(2.5 + random() * 2.5), wait); add(play('stand_up'), wait); break;
    case 'nap_play': {
      // Quiet solo play a couple of body lengths away, pouncing away from the sleeper.
      const away: -1 | 1 = a.x >= b.x ? 1 : -1;
      const far = Math.max(a.hitW, b.hitW);
      const spot = clamp(b.x + away * (gap + 1.2 * far));
      const land = clamp(spot + away * 1.1 * far);
      add(go(spot), wait); add(face(away), wait); add(play('crouch_wiggle'), wait);
      add({ do: 'play', clip: 'pounce', x: land }, wait); add(play('swat'), wait);
      add(face(away === 1 ? -1 : 1), wait); add(play('happy_hop'), wait); break;
    }
  }
  return beats;
}

const LIVELY_CLIPS: readonly PetClipName[] = ['happy_hop', 'pounce', 'social_startle_jump', 'social_play_roll', 'flop', 'run'];
const WATCH_MODES: readonly SocialSnapshot['mode'][] = ['ground_idle', 'sit', 'perch_sit', 'look_around'];
/** The partner is leasing a toy that is out and not being dragged. */
function toyHeldBy(input: SocialInput, id: string): boolean {
  return !!input.toy && !input.toy.dragging && input.toyOwnerId === id;
}
/** Free to travel: awake, on a floor or window top (not the orb, a bed or mid-air). Only modes that
 * reach the brain's goal step can take a hint; toy watchers may also go see the toy. */
function canApproach(p: SocialSnapshot, forToy: boolean): boolean {
  return !p.held && !p.petted && !p.hidden && !p.goalWalk && !p.bedId && p.surface !== null && !sleeping(p) &&
    (['ground_idle', 'sit', 'perch_sit', 'ground_walk', 'perch_walk'].includes(p.mode) || forToy && p.mode === 'watch_cursor');
}
/** Somewhere to go: a visible partner standing (or sleeping) on a floor or window top. */
function approachTarget(p: SocialSnapshot): boolean {
  return !p.held && !p.petted && !p.hidden && !p.goalWalk && p.surface !== null && p.mode !== 'social';
}
function toySurfaceId(toy: ToyBrainInput): string | number | null {
  return toy.surfaceKind === 'window' ? toy.surfaceWindowId ?? null : null;
}
/** Close enough for the picker: same surface and in range (toy: on the toy's surface, near it). */
function arrivedNear(m: SocialSnapshot, t: SocialSnapshot, toy: ToyBrainInput | null): boolean {
  if (!toy) return sameSocialSurface(m, t) && Math.abs(m.x - t.x) <= 700;
  return !!m.surface && m.surface.id === toySurfaceId(toy) && Math.abs(toy.y - m.surface.y) <= 48 * m.scale && Math.abs(m.x - toy.x) <= 400;
}
/** Where the mover should stand: beside the partner on its surface, approached from the mover's side. */
function approachHint(m: SocialSnapshot, t: SocialSnapshot, toy: ToyBrainInput | null, token: string): PetApproachHint | null {
  const s = (m.scale + t.scale) / 2;
  const standoff = (m.hitW + t.hitW) / 2 + 24 * s;
  if (toy) {
    const side = m.x <= toy.x ? -1 : 1;
    // A toy in mid-bounce has no surface yet: aim for the floor under the partner.
    const y = toySurfaceId(toy) === null && t.surface?.id === null ? t.surface.y : toy.y;
    return { token, x: toy.x + side * standoff * 1.5, y, windowId: toySurfaceId(toy), faceX: toy.x };
  }
  if (!t.surface) return null;
  const { x1, x2, y, id } = t.surface;
  let side: -1 | 1 = m.x <= t.x ? -1 : 1;
  if (t.x + side * standoff < x1 || t.x + side * standoff > x2) side = side === 1 ? -1 : 1;
  return { token, x: Math.max(x1, Math.min(x2, t.x + side * standoff)), y, windowId: id, faceX: t.x };
}

/** Runs once BEFORE every brain. Only previous-frame acknowledgements advance a beat. */
export function stepPetSocial(previous: SocialState, input: SocialInput, dtSeconds: number, rng: SocialRng = socialRng) {
  const dt = Math.max(0, Math.min(0.1, dtSeconds));
  const state: SocialState = { ...previous, cooldowns: { ...previous.cooldowns }, active: previous.active.map((i) => ({ ...i })), ...(previous.itemGameCounts ? { itemGameCounts: { ...previous.itemGameCounts } } : {}),
    approaches: (previous.approaches ?? []).map((a) => ({ ...a })), approachCooldowns: { ...previous.approachCooldowns }, primed: { ...previous.primed } };
  const random = () => { const next = rng(state.seed); state.seed = next.seed; return next.value; };
  const wanderStarts = new Set(input.pets.filter((p) => p.mode === 'ground_walk' && previous.lastModes[p.id] !== 'ground_walk').map((p) => p.id));
  state.lastModes = Object.fromEntries(input.pets.map((p) => [p.id, p.mode]));
  const directives: Record<string, SocialDirective | null> = Object.fromEntries(input.pets.map((p) => [p.id, null]));
  const approaches: Record<string, PetApproachHint | null> = Object.fromEntries(input.pets.map((p) => [p.id, null]));
  const watch: Record<string, number | null> = Object.fromEntries(input.pets.map((p) => [p.id, null]));
  const quiet = !!input.settings.quiet;
  let toyOwnerId = input.toyOwnerId ?? null;
  const enabled = input.settings.enabled && input.settings.petsPlayTogether !== false && !input.fullscreen && !input.focusJustCompleted && !input.focusRunning;
  for (const key of Object.keys(state.cooldowns)) state.cooldowns[key] = Math.max(0, state.cooldowns[key] - dt);
  for (const table of [state.approachCooldowns!, state.primed!]) for (const key of Object.keys(table)) {
    table[key] -= dt;
    if (table[key] <= 0) delete table[key];
  }
  for (let i = 0; i < input.pets.length; i++) for (let j = i + 1; j < input.pets.length; j++) {
    const key = pairKey(input.pets[i].id, input.pets[j].id);
    // S1: they notice each other soon after load (quiet keeps the old 20-40 s).
    if (!(key in state.cooldowns)) state.cooldowns[key] = quiet ? 20 + random() * 20 : 8 + random() * 7;
  }
  const finish = (interaction: SocialInteraction, cancelled: boolean) => {
    // Squared uniform. Normal: 30-90 s (mean 50 s), so with the script, chance gate and an
    // approach walk the pair meets every minute or two. Quiet: 90-210 s (mean 130 s).
    state.cooldowns[pairKey(interaction.a, interaction.b)] = quiet ? 90 + random() ** 2 * 120 : 30 + random() ** 2 * 60;
    state[cancelled ? 'cancelled' : 'completed']++;
  };
  state.active = state.active.filter((interaction) => {
    interaction.elapsed += dt;
    const a = input.pets.find((p) => p.id === interaction.a), b = input.pets.find((p) => p.id === interaction.b);
    const passive = (role: 'a' | 'b') => interaction.passive === role;
    const toyGone = (interaction.kind === 'toy_squabble' && (!input.toy || input.toy.dragging || !input.toyOwnerId || ![interaction.a, interaction.b].includes(input.toyOwnerId)))
      || (interaction.kind === 'ball_pass' && (!input.toy || input.toy.kind !== 'yarn' || input.toy.play !== 'dribble' || input.toy.dragging));
    const propGone = Boolean(interaction.propId && !input.props?.some((p) => p.id === interaction.propId));
    const windowMoved = interaction.surfaceX1 !== undefined && (!a?.surface || Math.abs(a.surface.x1 - interaction.surfaceX1) > 8);
    const aborted = (p: SocialSnapshot, role: 'a' | 'b') => p.held || p.petted || p.hidden || p.mode === 'fall' ||
      p.goalWalk && !passive(role) || (!passive(role) && interaction.elapsed > dt + 1e-8 && (p.mode !== 'social' || p.socialToken?.split(':')[0] !== interaction.id));
    if (!enabled || toyGone || propGone || windowMoved || !a || !b || !sameSocialSurface(a, b) || aborted(a, 'a') || aborted(b, 'b') ||
      (input.settings.rested && interaction.kind !== 'nap_together') || interaction.elapsed >= interaction.timeout) { finish(interaction, true); return false; }
    let beat = interaction.beats[interaction.beat];
    const token = `${interaction.id}:${interaction.beat}`;
    let done = (passive('a') || a.socialBeatDone === token) && (passive('b') || b.socialBeatDone === token);
    if (beat.ballApproach && input.toy) {
      const role = beat.ballApproach.role;
      const kicker = role === 'a' ? a : b;
      const receiver = role === 'a' ? b : a;
      const dir: -1 | 1 = receiver.x >= input.toy.x ? 1 : -1;
      const lo = Math.max(a.surface!.x1, b.surface!.x1), hi = Math.min(a.surface!.x2, b.surface!.x2);
      const tx = Math.max(lo, Math.min(hi, input.toy.x - dir * 24 * kicker.scale));
      beat = { ...beat, [role]: go(tx, 'trot') };
      const closeToBall = Math.abs(input.toy.x - kicker.x) <= 56 * kicker.scale;
      done = (kicker.socialBeatDone === token || Math.abs(kicker.x - tx) <= 10 * kicker.scale) && closeToBall && Math.abs(input.toy.vx) <= 150 * kicker.scale;
      if (done) {
        // Point the subsequent face and swat beats toward the partner's live side.
        const nextSwatIdx = interaction.beat + 2;
        const nextFaceIdx = interaction.beat + 1;
        interaction.beats = interaction.beats.map((entry, idx) => {
          if (idx === nextFaceIdx) return { ...entry, [role]: face(dir) };
          if (idx === nextSwatIdx) {
            const act = entry[role];
            if (act.do === 'play') return { ...entry, [role]: { ...act, toySwatFacing: dir } };
          }
          return entry;
        });
      }
    }
    if (interaction.kind === 'nap_together' && interaction.beat === 3) {
      if (!sleeping(b) && interaction.wakeAt === undefined) interaction.wakeAt = interaction.elapsed + (interaction.wakeDelay ?? 1);
      done = interaction.wakeAt !== undefined && interaction.elapsed >= interaction.wakeAt;
    }
    if (interaction.kind === 'follow_leader' && interaction.beat === 0) {
      done = a.mode !== 'ground_walk' || interaction.elapsed >= 20 - CLIP_DURATIONS_SEC.sit_down - 0.9;
      beat = { ...beat, b: go(a.x - a.facing * socialGap(a, b, 'follow_leader'), a.gait) };
      if (done) {
        // Once the wander ends, hold the leader still while the follower closes the gap and sits.
        interaction.passive = undefined;
        interaction.beats = interaction.beats.map((entry, index) => index === 1 ? { ...entry, b: beat.b } : entry);
      }
    }
    if (done) { interaction.beat++; beat = interaction.beats[interaction.beat]; }
    if (!beat) { finish(interaction, false); return false; }
    if (beat.toyOwner) toyOwnerId = interaction[beat.toyOwner];
    for (const role of ['a', 'b'] as const) if (!passive(role)) directives[interaction[role]] = { token: `${interaction.id}:${interaction.beat}`, action: beat[role], allowRested: interaction.kind === 'nap_together', ...(interaction.propId ? { propId: interaction.propId } : {}) };
    return true;
  });
  // S1 approach: an idle pet walks, jumps or hops over to its partner. The brain
  // follows the hint with its own goal machinery; arrival primes the picker.
  const byId = (id: string) => input.pets.find((p) => p.id === id);
  const inPlay = new Set(state.active.flatMap((i) => [i.a, i.b]));
  const endApproach = (ap: SocialApproach, outcome: 'arrived' | 'failed' | 'dropped') => {
    const key = pairKey(ap.mover, ap.target);
    if (outcome === 'arrived') {
      state.primed![key] = 6;
      state.approachesArrived = (state.approachesArrived ?? 0) + 1;
    } else if (outcome === 'failed') state.approachCooldowns![key] = 30 + random() * 30;
  };
  state.approaches = state.approaches!.filter((ap) => {
    ap.elapsed += dt;
    const mover = byId(ap.mover), target = byId(ap.target);
    if (!enabled || input.settings.rested || input.force || !mover || !target || inPlay.has(ap.mover) || inPlay.has(ap.target) ||
      [mover, target].some((p) => p.held || p.petted || p.hidden)) { endApproach(ap, 'dropped'); return false; }
    if (ap.toy && !toyHeldBy(input, ap.target)) { endApproach(ap, 'dropped'); return false; }
    if (mover.approachToken === ap.id && mover.goalKind === 'peer') ap.accepted = true;
    if (!ap.accepted) {
      // The brain only takes the hint when she is free to travel (not grooming, focus, Rest...).
      if (ap.elapsed > 2) { endApproach(ap, 'failed'); return false; }
    } else if (mover.goalKind !== 'peer') {
      // Goal over: still in the air after the hop-up, so wait for the landing.
      if (!mover.surface || ['hop_up', 'fall', 'land_ledge', 'land'].includes(mover.mode)) return true;
      endApproach(ap, arrivedNear(mover, target, ap.toy ? input.toy! : null) ? 'arrived' : 'failed');
      return false;
    }
    if (ap.elapsed > 40) { endApproach(ap, 'failed'); return false; }
    const hint = approachHint(mover, target, ap.toy ? input.toy! : null, ap.id);
    if (!hint) { endApproach(ap, 'failed'); return false; }
    approaches[ap.mover] = hint;
    return true;
  });
  const occupied = new Set([...previous.active.flatMap((i) => [i.a, i.b]), ...state.active.flatMap((i) => [i.a, i.b])]);
  const hasItemGames = Boolean(input.props?.length || input.toy?.play === 'dribble' || (input.force && ITEM_GAME_KINDS.includes(input.force as ItemGameKind)));
  if (enabled) for (let i = 0; i < input.pets.length; i++) for (let j = i + 1; j < input.pets.length; j++) {
    if (input.force && (i !== 0 || j !== 1)) continue;
    const p = input.pets[i], q = input.pets[j];
    if (occupied.has(p.id) || occupied.has(q.id)) continue;
    const key = pairKey(p.id, q.id);
    const options: { kind: SocialPlayKind; a: SocialSnapshot; b: SocialSnapshot; weight: number }[] = [];
    for (const [a, b] of [[p, q], [q, p]]) for (const kind of SOCIAL_KINDS) {
      if ((!input.force || kind === input.force) && canStart(kind, a, b, input, wanderStarts)) options.push({ kind, a, b, weight: SOCIAL_WEIGHTS[kind] });
    }
    if (hasItemGames) {
      for (const kind of ITEM_GAME_KINDS) {
        const baseW = kind === 'ball_pass' ? 28 : 14;
        const played = state.itemGameCounts?.[kind] ?? 0;
        const w = baseW / (1 + played * 2);
        if ((!input.force || kind === input.force) && canStartItemGame(kind, p, q, input)) options.push({ kind, a: p, b: q, weight: w });
      }
    }
    // Poisson opportunity gate: .2/s (.1/s quiet) AFTER the pair cooldown. A pet that
    // just walked over to its partner skips both (the meeting was the point).
    const primed = !!state.primed![key];
    if (!options.length || !input.force && !primed && (state.cooldowns[key] > 0 || random() >= 1 - Math.exp(-dt * (input.settings.quiet ? 0.5 : 1) / 5))) continue;
    delete state.primed![key];
    // S1: a sleeping partner no longer forces a nap; nap is one weighted option among several.
    const pool = input.force ? [options[0]] : options;
    let roll = random() * pool.reduce((sum, o) => sum + o.weight, 0);
    const chosen = pool.find((o) => (roll -= o.weight) < 0) ?? pool[pool.length - 1];
    const { kind, a, b } = chosen;
    const isItemGame = ITEM_GAME_KINDS.includes(kind as ItemGameKind);
    if (isItemGame) {
      const k = kind as ItemGameKind;
      state.itemGameCounts = { ...state.itemGameCounts, [k]: (state.itemGameCounts?.[k] ?? 0) + 1 };
    }
    const built = isItemGame
      ? itemGameScript(kind as ItemGameKind, a, b, input, random)
      : { beats: script(kind as SocialKind, a, b, random, input.toy?.x), propId: undefined };
    const interaction: SocialInteraction = { id: `s${++state.serial}`, kind, a: a.id, b: b.id, beats: built.beats, beat: 0, elapsed: 0,
      timeout: kind === 'nap_together' ? 150 : kind === 'follow_leader' ? 21 : 55,
      ...(built.propId ? { propId: built.propId } : {}),
      ...(a.surface && a.surface.id !== null ? { surfaceX1: a.surface.x1 } : {}),
      passive: SLEEPER_KINDS.includes(kind as SocialKind) ? 'b' : kind === 'follow_leader' ? 'a' : undefined, wakeDelay: 0.5 + random() * 1.5 };
    state.active.push(interaction); state.started++; occupied.add(a.id); occupied.add(b.id);
    for (const role of ['a', 'b'] as const) if (interaction.passive !== role) directives[interaction[role]] = { token: `${interaction.id}:0`, action: interaction.beats[0][role], allowRested: kind === 'nap_together', ...(interaction.propId ? { propId: interaction.propId } : {}) };
  }
  // Start an approach for a free pair that is apart (or a toy the partner is playing with).
  if (enabled && !input.settings.rested && !input.force) for (let i = 0; i < input.pets.length; i++) for (let j = i + 1; j < input.pets.length; j++) {
    const p = input.pets[i], q = input.pets[j];
    if (occupied.has(p.id) || occupied.has(q.id)) continue;
    if (state.approaches.some((ap) => [ap.mover, ap.target].some((id) => id === p.id || id === q.id))) continue;
    const key = pairKey(p.id, q.id);
    if (state.approachCooldowns![key]) continue;
    let pick: [SocialSnapshot, SocialSnapshot] | null = null;
    let toy = false;
    for (const [m, o] of [[p, q], [q, p]] as const) {
      if (!pick && toyHeldBy(input, o.id) && canApproach(m, true) && !tired(m, input) && !arrivedNear(m, o, input.toy!)) { pick = [m, o]; toy = true; }
    }
    if (!pick) {
      if (state.cooldowns[key] > 0 || input.toy) continue;
      if (sameSocialSurface(p, q) && Math.abs(p.x - q.x) <= 700) continue; // close enough: the picker handles it
      const movers = ([[p, q], [q, p]] as const).filter(([m, o]) => canApproach(m, false) && !tired(m, input) && approachTarget(o));
      if (!movers.length) continue;
      // Only one can go (the other is asleep, in a bed, busy...) or a seeded coin decides.
      pick = movers.length === 1 ? [movers[0][0], movers[0][1]] : random() < 0.5 ? [p, q] : [q, p];
    }
    // Opportunity gate: noticing the toy is quick; wandering over is .2/s (.1/s quiet).
    if (random() >= 1 - Math.exp(-dt * (toy ? 1 : quiet ? 0.1 : 0.2))) continue;
    const ap: SocialApproach = { id: `a${(state.approachSerial = (state.approachSerial ?? 0) + 1)}`, mover: pick[0].id, target: pick[1].id, elapsed: 0, accepted: false, toy };
    const hint = approachHint(pick[0], pick[1], toy ? input.toy! : null, ap.id);
    if (!hint) continue;
    state.approaches.push(ap); state.approachesStarted = (state.approachesStarted ?? 0) + 1;
    approaches[ap.mover] = hint;
  }
  // Watching: an idle pet turns to look at a partner's hop, pounce, startle or zoomies.
  const lively = new Map<string, number>();
  for (const pet of input.pets) {
    if (pet.hidden || pet.held) continue;
    const interaction = state.active.find((it) => it.a === pet.id || it.b === pet.id);
    const action = interaction?.beats[interaction.beat]?.[interaction.a === pet.id ? 'a' : 'b'];
    const excited = ['celebrate', 'pounce', 'chase'].includes(pet.mode) || pet.mode === 'go_to' && pet.gait === 'run' ||
      pet.mode === 'social' && !!action && (action.do === 'play' && LIVELY_CLIPS.includes(action.clip) || action.do === 'go_to' && action.gait === 'run');
    if (excited) lively.set(pet.id, pet.x);
  }
  if (enabled && lively.size) for (const pet of input.pets) {
    if (!WATCH_MODES.includes(pet.mode) || pet.goalWalk || pet.bedId || occupied.has(pet.id) || approaches[pet.id]) continue;
    let best: number | null = null;
    for (const other of input.pets) {
      const x = lively.get(other.id);
      if (other.id === pet.id || x === undefined || Math.abs(x - pet.x) > 900 || Math.abs(other.y - pet.y) > 500) continue;
      if (best === null || Math.abs(x - pet.x) < Math.abs(best - pet.x)) best = x;
    }
    if (best !== null && Math.abs(best - pet.x) > 4) watch[pet.id] = best;
  }
  // Removed pets must not leave permanent cooldown entries behind (including id reuse).
  for (const key of Object.keys(state.cooldowns)) if (!(JSON.parse(key) as string[]).every((id) => input.pets.some((p) => p.id === id))) delete state.cooldowns[key];
  return { state, directives, toyOwnerId, approaches, watch };
}
