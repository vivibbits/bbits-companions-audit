import type { PetPropInput } from './placedProps';
import { chooseAmbientProp, chooseAmbientX, distributeEmptyProps } from './petSpaceChoices';
import { isBoxPropId, isCartPropId, isPlacePropId, isUsageBloomPropId } from './petItems';
import {
  buildDropPlayBeats,
  buildPropPlayBeats,
  DROP_BESIDE_PX,
  perchSpot,
  VERY_HIGH_DROP_HIT_H,
  type DropLanding,
  propBeatInProp,
  propBeatPhase,
  type CameraTriggerEvent,
  type PropFxEvent,
  type PropFxKind,
  type PropPlaySession,
} from './propPlay';
import type { SocialDirective } from './petSocial';
import { builtInPetGeometry, PET_KINDS, type BuiltInPetKind, type PetKind } from './petKinds';

export type { CameraTriggerEvent, PropFxEvent, PropFxKind, PropPlaySession };
import {
  DEFAULT_CAT_WIDTH_PX,
  edgeNeighbor,
  groundSurfaceForMonitor,
  monitorAt,
  nearestSurfaceBelow,
  nearestWorkArea,
  normalizedWorkAreas,
  orbSurface,
  reachableMonitorsFrom,
  visiblePerchSegments,
  type PerchSegment,
  type Surface,
  type WindowRect,
  type WorkAreaRect,
} from './perch';
import {
  PetGestureClassifier,
  PetMood,
  zoneAtPoint,
  type PetGesturePhase,
  type PetZoneKind,
  type RectBox,
} from './petGestures';
import {
  clampDeskPetScale,
  DEFAULT_DESK_PET_SCALE,
  type DeskPetSettings,
} from './settings';
import type { PetBedInput } from './beds';
import { getFoodSpec, type FoodEffect } from './petItems';
import {
  activityForMode,
  clamp01,
  FULL,
  HUNGRY,
  HUNGRY_CUE_GAP_SEC,
  INITIAL_NEEDS,
  LOW_ENERGY,
  DEEP_SLEEP_ENERGY,
  MIN_AWAKE_SEC,
  NAP_ENERGY,
  needsEnabled,
  stepNeeds,
  WAKE_ENERGY,
} from './petNeeds';

export type { PetBedInput };

export type PetClipName =
  | 'idle'
  | 'walk'
  | 'trot'
  | 'run'
  | 'run_stop'
  | 'pet_head'
  | 'pet_chin'
  | 'pet_back'
  | 'held'
  | 'crouch_wiggle'
  | 'eat'
  | 'flop'
  | 'happy_hop'
  | 'boop'
  | 'land'
  | 'pounce'
  | 'swat'
  | 'stretch'
  | 'lie_down'
  | 'sleep'
  | 'wake_up'
  | 'sit_down'
  | 'groom'
  | 'scratch_ear'
  | 'look_around'
  | 'stand_up'
  | 'jump_up'
  | 'land_ledge'
  | 'peek_down'
  | 'hop_down'
  | 'social_nose_touch'
  | 'social_sniff'
  | 'social_cheek_rub'
  | 'social_receive'
  | 'social_groom_other'
  | 'social_startle_jump'
  | 'social_play_roll';

export type PetModeState =
  | 'prop'
  | 'social'
  | 'ground_idle'
  | 'ground_walk'
  | 'sit'
  | 'sit_down'
  | 'groom'
  | 'scratch_ear'
  | 'look_around'
  | 'stand_up'
  | 'lie_down'
  | 'sleep'
  | 'wake_up'
  | 'nap'
  | 'watch_cursor'
  | 'chase'
  | 'go_to'
  | 'run_stop'
  | 'crouch'
  | 'pounce'
  | 'swat'
  | 'eat'
  | 'perch_walk'
  | 'perch_sit'
  | 'peek_down'
  | 'ride'
  | 'hop_up'
  | 'land_ledge'
  | 'fall'
  | 'land'
  | 'held'
  | 'petted'
  | 'orb_attend'
  | 'orb_nap'
  | 'celebrate'
  | 'hidden';

const clipsManifest = PET_KINDS['little-vivi'].clipsManifest;
const CLIPS_FPS = clipsManifest.fps > 0 ? clipsManifest.fps : 24;
const CLIP_DURATION_MAP: Record<string, number> = {};
/** Ground speed (metres/s, model space) each locomotion loop was animated for. */
const CLIP_SPEED_MPS = Object.fromEntries(
  Object.entries(PET_KINDS).map(([kind, pet]) => [kind, Object.fromEntries(
    pet.clipsManifest.clips
      .filter((entry) => 'speed_mps' in entry && typeof entry.speed_mps === 'number' && Number.isFinite(entry.speed_mps) && entry.speed_mps > 0)
      .map((entry) => [entry.name, (entry as { speed_mps: number }).speed_mps]),
  )]),
) as Record<BuiltInPetKind, Record<string, number>>;
for (let i = 0; i < clipsManifest.clips.length; i++) {
  const entry = clipsManifest.clips[i] as { name: string; frame_count: number; speed_mps?: number };
  CLIP_DURATION_MAP[entry.name] = entry.frame_count / CLIPS_FPS;
}

/**
 * Screen px per model metre at scale 1: the renderer's 28Ãƒâ€šÃ‚Â° camera at 3.05 m frames
 * 2Ãƒâ€šÃ‚Â·3.05Ãƒâ€šÃ‚Â·tan(14Ãƒâ€šÃ‚Â°) ÃƒÂ¢Ã¢â‚¬Â°Ã‹â€  1.521 m in the 240 px canvas.
 */
const PX_PER_METRE = 240 / (2 * 3.05 * Math.tan((14 * Math.PI) / 180));

/**
 * Locomotion loops play faster than authored (the chibi stride is short, so true speed
 * would be a crawl). Screen speed is scaled by the same rate, so feet stay planted.
 */
export const CLIP_PLAYBACK_RATE: Readonly<Partial<Record<PetClipName, number>>> = Object.freeze({
  walk: 2.0,
  trot: 1.5,
  run: 1.5,
});

/** px/s at scale 1 that keeps the clip's feet planted, or the fallback before the clip exists. */
function gaitSpeedPx(clip: 'walk' | 'trot' | 'run', fallback: number, kind: PetKind): number {
  if (kind !== 'little-vivi' && kind !== 'doro') return fallback;
  if (kind !== 'little-vivi' && kind !== 'doro') return fallback;
  const mps = CLIP_SPEED_MPS[kind][clip];
  return mps ? mps * PX_PER_METRE * (CLIP_PLAYBACK_RATE[clip] ?? 1) : fallback;
}

export type PetGait = 'walk' | 'trot' | 'run';

export interface PetGoal {
  /** 'peer' (S1, multi-pet only): walk/hop over to a partner the social director picked. */
  kind: 'call' | 'window' | 'bed' | 'peer';
  /** Call: the cursor point. Window: unused (the live window rect is looked up by id). */
  x: number;
  y: number;
  windowId: string | number | null;
  elapsed: number;
  /** Bed goals: which bed, and whether she is going there to nap or just to sit a while. */
  bedId?: string | null;
  purpose?: 'nap' | 'sit';
  /** Peer goals: the partner's x, to face on arrival. */
  faceX?: number;
  /**
   * Call goals: 'shake' = the owner called her with a mouse shake (drives the call-cursor badge). Absent for the
   * other 'call' goals (Rest overflow beside a shared bed). Dropped when she is picked up or hidden; the walk itself
   * is unchanged.
   */
  source?: 'shake';
}

/**
 * Call-cursor badge signal (only present while a mouse-shake call is live or on the frame it ends):
 * 'start' = a shake call was just issued (also on a repeat shake), 'answering' = still on her way,
 * 'arrived' = she reached the call point, 'cancelled' = the call ended any other way (picked up, focus,
 * a new goal, timeout, hidden).
 */
export type PetShakeCallSignal = 'start' | 'answering' | 'arrived' | 'cancelled';

/** Social director hint (S1): go to the partner at (x, y) on `windowId` (null = floor). */
export interface PetApproachHint {
  token: string;
  x: number;
  y: number;
  windowId: string | number | null;
  faceX: number;
}

/** Horizontal reversals (each >= SHAKE_MIN_SWING_PX) within SHAKE_WINDOW_SEC that count as "come here". */
const SHAKE_REVERSALS = 4;
const SHAKE_MIN_SWING_PX = 70;
const SHAKE_WINDOW_SEC = 1.0;
/** A swing slower than this is ordinary pointing, not a shake. */
const SHAKE_MAX_SWING_SEC = 0.3;
/** A swing that drifts up/down more than this share of its width is not a side-to-side shake. */
const SHAKE_MAX_VERTICAL_RATIO = 0.5;
/** A goal she can't reach in this long is dropped. */
const GOAL_TIMEOUT_SEC = 30;
/** Minimum time between reactions to window clicks, so normal work doesn't send her running constantly. */
const WINDOW_REACT_COOLDOWN_SEC = 6;
/** After a bed visit (or a failed trip to one) she leaves the beds alone this long. */
const BED_VISIT_COOLDOWN_SEC = 90;
const PROP_TRAVEL_STALL_SEC = 2.5;
const PROP_FAILED_VISIT_COOLDOWN_SEC = 30;
/** Chance, when she picks something new to do while idle, that she goes to sit in a bed. */
const BED_SIT_CHANCE = 0.14;

function manifestDuration(name: PetClipName): number {
  const d = CLIP_DURATION_MAP[name];
  return typeof d === 'number' && Number.isFinite(d) && d > 0 ? d : 1.0;
}

/** Exact clip durations (seconds) derived from `public/pets/little-vivi/clips.json`. */
export const CLIP_DURATIONS_SEC: Readonly<Record<PetClipName, number>> = Object.freeze({
  idle: manifestDuration('idle'),
  walk: manifestDuration('walk'),
  trot: manifestDuration('trot'),
  run: manifestDuration('run'),
  run_stop: manifestDuration('run_stop'),
  pet_head: manifestDuration('pet_head'),
  pet_chin: manifestDuration('pet_chin'),
  pet_back: manifestDuration('pet_back'),
  held: manifestDuration('held'),
  crouch_wiggle: manifestDuration('crouch_wiggle'),
  eat: manifestDuration('eat'),
  flop: manifestDuration('flop'),
  happy_hop: manifestDuration('happy_hop'),
  boop: manifestDuration('boop'),
  land: manifestDuration('land'),
  pounce: manifestDuration('pounce'),
  swat: manifestDuration('swat'),
  stretch: manifestDuration('stretch'),
  lie_down: manifestDuration('lie_down'),
  sleep: manifestDuration('sleep'),
  wake_up: manifestDuration('wake_up'),
  sit_down: manifestDuration('sit_down'),
  groom: manifestDuration('groom'),
  scratch_ear: manifestDuration('scratch_ear'),
  look_around: manifestDuration('look_around'),
  stand_up: manifestDuration('stand_up'),
  jump_up: manifestDuration('jump_up'),
  land_ledge: manifestDuration('land_ledge'),
  peek_down: manifestDuration('peek_down'),
  hop_down: manifestDuration('hop_down'),
  social_nose_touch: manifestDuration('social_nose_touch'),
  social_sniff: manifestDuration('social_sniff'),
  social_cheek_rub: manifestDuration('social_cheek_rub'),
  social_receive: manifestDuration('social_receive'),
  social_groom_other: manifestDuration('social_groom_other'),
  social_startle_jump: manifestDuration('social_startle_jump'),
  social_play_roll: manifestDuration('social_play_roll'),
});

export interface ToyBrainInput {
  kind: 'yarn' | 'feather' | 'treat';
  /** The item id (N1 foods are treat-kind toys with their own reaction); absent for legacy toys. */
  itemId?: string;
  /** Per-item play style hint; absent for legacy toys. */
  play?: 'dribble' | 'nudge';
  x: number;
  y: number;
  vx: number;
  vy: number;
  dragging: boolean;
  interested: boolean;
  restingOnSurface: boolean;
  /** 'prop' = resting on a placed item's top, above the floor (I5). */
  surfaceKind: 'ground' | 'window' | 'orb' | 'prop' | null;
  surfaceWindowId: string | number | null;
  featherSpeed: number;
}

export interface PetToyReaction {
  kind: 'swat_yarn' | 'pounce_yarn' | 'nudge_yarn' | 'catch_feather' | 'eating_treat' | 'ate_treat' | 'bat_off';
  facing: -1 | 1;
}

export type PetYawMode = 'profile' | 'three_quarter' | 'held';

export interface PetFxEvent {
  kind: 'heart' | 'sparkle' | 'purr' | 'puff' | 'flash';
  x: number;
  y: number;
  count: number;
}

export interface PetPointerInput {
  phase: PetGesturePhase;
  x: number;
  y: number;
  time: number;
}

export interface OrbRectInput {
  x: number;
  y: number;
  w: number;
  h: number;
  open: boolean;
}

/** Previous-frame public state; bedId includes a bed reserved by a travel goal. */
export interface PetPeerSnapshot {
  id: string;
  kind: PetKind;
  x: number;
  y: number;
  facing: -1 | 1;
  mode: PetModeState;
  bedId: string | null;
  propId?: string | null;
  ambientDestination?: { x: number; y: number };
  hitW: number;
  hitH: number;
  /** N1: full, leaving the food that is out (not a candidate for the food lease). Absent = false. */
  ignoresFood?: boolean;
  /** N1: hungry (fullness below HUNGRY); gets the food lease first while Needs is on. Absent = false. */
  hungry?: boolean;
}

export interface PetBrainInput {
  petId?: string;
  kind?: PetKind;
  others?: readonly PetPeerSnapshot[];
  social?: SocialDirective | null;
  /** Multi-pet only: the director asks this (free, awake) pet to go to a partner. */
  approach?: PetApproachHint | null;
  /** Multi-pet only: a partner nearby is hopping/pouncing/zooming; an idle pet turns to watch. */
  watchPeerX?: number | null;
  /** Shared toy lease, acquired by the first pet to reach/catch it. */
  toyOwnerId?: string | null;
  /** N1 (set by stepPetBrain): food is out but she is full, so `toy` was hidden from her. */
  foodLeft?: boolean;
  cursor: { x: number; y: number } | null;
  windows: readonly WindowRect[];
  workAreas: readonly WorkAreaRect[];
  orb: OrbRectInput | null;
  focusRunning: boolean;
  focusJustCompleted: boolean;
  pointerEvents: readonly PetPointerInput[];
  fullscreen: boolean;
  settings: DeskPetSettings;
  /** Optional explicit scale override; defaults to `settings.scale` (0.72). */
  catScale?: number;
  /** Optional active toy snapshot from `toys.ts`. */
  toy?: ToyBrainInput | null;
  /** Beds on the desktop (from `beds.ts`); she naps and sits in them. */
  beds?: readonly PetBedInput[];
  props?: readonly PetPropInput[];
  nowMs?: number;
  camera?: { id: string; nonce: number; x: number; y: number; sourcePetId?: string } | null;
  /** Owner click or preview trigger asking a pet to come play with a placed prop now. */
  playProp?: { id: string; petId?: string; nonce: number; ownerOrder?: 'bed' | 'prop' } | null;
  /** Something nearby fell (a pet knocked an item off): pets within 400 px (scaled) turn to look. */
  lookAt?: { nonce: number; x: number; y: number; sourcePetId?: string } | null;
  /**
   * Set by `stepPetBrain` when the multi-pet lease filter narrows `props`: every placed item, so an owner drop can
   * land on (or next to) an item this pet was not leased (BRIEF-I5 section 7). Leases are then checked against `others`.
   */
  allProps?: readonly PetPropInput[];
  /** All placed beds (multi-pet drops). */
  allBeds?: readonly PetBedInput[];
  /** Triggered when a driven shopping cart crashes into a traffic cone: ejects any pet riding inside. */
  cartCrash?: { cartId: string; dir: -1 | 1; hard: boolean; nonce: number } | null;
}

export interface PetBrainOutput {
  /** Optional character-specific awake seated pose; generic pets keep their existing idle. */
  seated?: boolean;
  previewTimeSec?: number;
  /** Y-axis rotation of the placed bed, supplied by the overlay for rendering. */
  supportYawDeg?: number;
  supportPitchDeg?: number;
  supportRollDeg?: number;
  inPropId?: string | null;
  propCooldown?: { id: string; nextAtMs: number };
  propFx?: PropFxEvent;
  cameraTrigger?: CameraTriggerEvent;
  /** Absent (not null) unless she is answering a mouse-shake call, or one ended this frame. */
  shakeCall?: PetShakeCallSignal;
  x: number;
  y: number;
  facing: -1 | 1;
  yawMode: PetYawMode;
  clip: PetClipName;
  loop: boolean;
  speech?: never;
  socialBeatDone?: string;
  /** Restarts repeated one-shots even when adjacent beats use the same clip. */
  socialClipToken?: string;
  fx: readonly PetFxEvent[];
  interactiveRect: RectBox;
  hidden: boolean;
  tiltDeg: number;
  squash: number;
  lookYawDeg: number;
  toyReaction?: PetToyReaction | null;
  /** The bed she is inside (its front rim is drawn over her), or null. */
  bedId?: string | null;
  mood: {
    affection: number;
    joy: number;
    annoyance: number;
    bondLevel: number;
  };
}

export interface PetBrainState {
  cameraNonce?: number;
  lookAtNonce?: number;
  playPropNonce?: number;
  ownerOrderAcceptedNonce?: number;
  cartCrashNonce?: number;
  lastMushroomNapSec?: number;
  /** Owner drop in progress (BRIEF-I5 s7): her anchor y when released. Only set while items are placed. */
  dropFromY?: number;
  propVisit?: PropPlaySession;
  propCooldowns?: Record<string, number>;
  propCooldownEvent?: { id: string; nextAtMs: number };
  propFxSeq?: number;
  propFxEvent?: PropFxEvent;
  cameraTriggerEvent?: CameraTriggerEvent;
  /** One-frame shake-call event for the badge signal; cleared at the start of every step. */
  shakeCallEvent?: 'start' | 'arrived';
  nudgeBoat?: boolean;
  socialToken?: string;
  socialBeatDone?: string;
  socialAction?: SocialDirective['action'];
  socialActionSec?: number;
  socialStartX?: number;
  socialStartY?: number;
  socialPropId?: string;
  socialBeatFxFired?: boolean;
  socialBeatSwatFired?: boolean;
  socialBeatCamFired?: boolean;
  socialLastLoopFxAt?: number;
  mode: PetModeState;
  x: number;
  y: number;
  facing: -1 | 1;
  time: number;
  rngState: number;

  // Timers
  modeTimer: number;
  stateDuration: number;
  noInteractionSec: number;
  /** Last social approach hint taken (multi-pet only; absent in solo runs). */
  approachToken?: string;
  oneShotRemaining: number;
  perchCooldownSec: number;
  playCooldownSec: number;
  idleVarietyCooldownSec: number;
  peekCooldownSec: number;
  wasRested: boolean;
  nextSitAction: 'groom' | 'scratch_ear' | 'look_around';

  // Walking / hopping / falling
  walkTargetX: number;
  walkTargetY: number | null;
  hopStartX: number;
  hopStartY: number;
  hopTargetX: number;
  hopTargetY: number;
  hopElapsed: number;
  hopDuration: number;
  hopTargetWindowId: string | number | null;
  hopTargetOrb: boolean;
  hopLandOnFinish: boolean;
  fallVy: number;
  fallVx: number;
  fallShortHop: boolean;

  // Pouncing
  pounceStartX: number;
  pounceStartY: number;
  pounceTargetX: number;
  pounceElapsed: number;
  pounceDuration: number;
  pounceSource: 'cursor' | 'yarn' | 'feather';

  // Toy interaction
  toyActionCooldownSec: number;
  eatTimer: number;
  featherLurkSec: number;
  /** Pounces in a row at a feather that has not moved; she gets bored at 2. */
  featherPounceStreak: number;
  featherPounceX: number;
  featherPounceY: number;
  crouchSource: 'cursor' | 'feather' | 'edge_jump';

  // Perching
  perchedWindowId: string | number | null;
  perchedWinX: number;
  perchedWinY: number;
  ignoreFallWindowId: string | number | null;
  perchedOnOrb: boolean;
  perchedOrbX: number;
  perchedOrbY: number;
  rideGraceSec: number;

  // Cursor tracking
  prevCursorX: number;
  prevCursorY: number;
  hasPrevCursor: boolean;
  cursorStillSec: number;
  cursorSpeed: number;
  lookYawDeg: number;

  // Petting / hold physics
  petZone: PetZoneKind;
  petClip: PetClipName;
  tiltDeg: number;
  tiltVel: number;
  squash: number;
  squashVel: number;
  stretchPlaying: boolean;
  /** Current travel gait; picked from the distance still to go (with hysteresis). */
  gait: PetGait;

  /** Where she is heading on purpose: called by a mouse shake, or the window you just clicked. */
  goal: PetGoal | null;
  // Mouse-shake detection (horizontal direction reversals)
  shakeDir: -1 | 0 | 1;
  shakeSegStartX: number;
  shakeExtremeX: number;
  shakeCount: number;
  shakeTimer: number;
  /** Time and vertical span of the current swing. */
  shakeSegSec: number;
  shakeSegMinY: number;
  shakeSegMaxY: number;
  /** She was dropped into her bed by the owner: stays there through a focus session. */
  ownerBed: boolean;
  // Foreground-window change detection
  focusSeen: boolean;
  lastFocusedWindowId: string | number | null;
  windowReactCooldownSec: number;

  // Beds
  /** The bed she is in (she rides it if it moves), or null. */
  inBedId: string | null;
  bedLastX: number;
  bedLastFeetY: number;
  /** What she is doing in the bed: about to nap, about to sit, or awake and about to leave. */
  bedPurpose: 'nap' | 'sit' | 'awake';
  hopTargetBedId: string | null;
  hopFromBedId: string | null;
  bedVisitCooldownSec: number;

  // Owned sub-controllers (pure, deterministic)
  classifier: PetGestureClassifier;
  mood: PetMood;

  // N1 needs (0..1). Frozen while Needs is off; the layer restores/saves them.
  energy: number;
  fullness: number;
  /** Seconds awake since she last slept; low energy only puts her to sleep after MIN_AWAKE_SEC. */
  awakeSec: number;
  /** Low energy: she has had her sleepy stretch and goes to sleep next. */
  sleepyStretched: boolean;
  /** She left the food that is out because she was full; she goes back for it once hungry. */
  foodDeclined: boolean;
  /** Seconds until the next hungry cue (no food out). */
  hungryCueSec: number;
  /** Pudding: seconds of crouch_wiggle left before its happy hop (0 = none). */
  jiggleSec: number;
}

/**
 * Projected 3D skinned-mesh bounds of `LittleVivi.glb` in the `240x240` renderer
 * camera (`PerspectiveCamera(28, 1)`, pos `(0, 0.62, 3.05)`, lookAt `(0, 0.56, 0)`,
 * `footY = 224`, `centerX = 120`) for `idle`.
 */
export const MEASURED_IDLE_BOUNDS_240 = Object.freeze({
  canvasSize: 240,
  footY: 224,
  centerX: 120,
  yaw0: Object.freeze({ minX: 29.67, maxX: 217.95, minY: 30.23, maxY: 220.76, width: 188.28, height: 190.53 }),
  yaw25: Object.freeze({ minX: 19.25, maxX: 209.86, minY: 27.57, maxY: 226.72, width: 190.61, height: 199.15 }),
  yawNeg25: Object.freeze({ minX: 38.65, maxX: 222.04, minY: 23.72, maxY: 226.06, width: 183.39, height: 202.34 }),
  hitMarginPx: 4,
});

/** Doro: envelope of every 24 fps idle pose, measured by measureIdleBounds.mjs. */
export const PET_IDLE_BOUNDS_240 = {
  'little-vivi': MEASURED_IDLE_BOUNDS_240,
  doro: {
    canvasSize: 240, footY: 224, centerX: 120,
    yaw0: { minX: 38.54, maxX: 213.86, minY: 23.87, maxY: 217.61, width: 175.32, height: 193.75 },
    yaw25: { minX: 54.38, maxX: 222.30, minY: 24.01, maxY: 220.10, width: 167.92, height: 196.08 },
    yawNeg25: { minX: 27.69, maxX: 198.42, minY: 24.56, maxY: 220.09, width: 170.73, height: 195.54 },
    hitMarginPx: 4,
  },
} as const;

const PET_HITBOX_240 = {
  'little-vivi': { halfW: 102, top: 200, bottom: 3 },
  // Ceil the union's distance from (120, 224); the idle paws sit above footY.
  doro: { halfW: 103, top: 201, bottom: 0 },
} as const;

export interface CatDimensions {
  scale: number;
  hitHalfW: number;
  hitTop: number;
  hitBottom: number;
  hitW: number;
  hitH: number;
  perchMinWidth: number;
  edgeMargin: number;
  groundEdgeMargin: number;
  maxJumpHeight: number;
  orbSitOffsetY: number;
  orbFanClearance: number;
  walkSpeed: number;
  trotSpeed: number;
  runSpeed: number;
  chaseSpeed: number;
  watchRadius: number;
}

const WALK_SPEED_PX = 115;
/** The feather must move this far (px at scale 1) before she hunts it again. */
const FEATHER_MOVED_PX = 40;
/** Pounces at a still feather before she gets bored of it. */
const FEATHER_BORED_STREAK = 2;
const CHASE_SPEED_PX = 165;
const TROT_SPEED_PX = 200;
const RUN_SPEED_PX = 330;
/** Distance left (px at scale 1) at which she picks up a trot / a run, and drops back. */
const TROT_ENTER_PX = 260;
const RUN_ENTER_PX = 560;
const RUN_EXIT_PX = 110;
const TROT_EXIT_PX = 70;
const GRAVITY_PX = 2400;
const WATCH_RADIUS_PX = 320;
const NAP_IDLE_SECONDS = 180;
const PERCH_DEBOUNCE_SECONDS = 4.0;
export const MAX_IDLE_SLEEP_SEC = 120;
export const MIN_IDLE_VARIETY_GAP_SEC = 10;
export const PEEK_DOWN_COOLDOWN_SEC = 10;
/** Pudding (F2): how long the crouch_wiggle plays before the happy hop. */
export const FOOD_JIGGLE_WIGGLE_SEC = 1.0;
export const MODE_SAFETY_CAPS_SEC: Readonly<Partial<Record<PetModeState, number>>> = Object.freeze({
  social: 165,
  lie_down: CLIP_DURATIONS_SEC.lie_down + 0.25,
  sleep: MAX_IDLE_SLEEP_SEC,
  wake_up: CLIP_DURATIONS_SEC.wake_up + 0.25,
  stand_up: CLIP_DURATIONS_SEC.stand_up + 0.25,
  sit_down: CLIP_DURATIONS_SEC.sit_down + 0.25,
  groom: CLIP_DURATIONS_SEC.groom * 2 + 0.25,
  scratch_ear: CLIP_DURATIONS_SEC.scratch_ear + 0.25,
  look_around: CLIP_DURATIONS_SEC.look_around * 2 + 0.25,
  peek_down: CLIP_DURATIONS_SEC.peek_down * 2 + 0.25,
  land_ledge: CLIP_DURATIONS_SEC.land_ledge + 0.25,
  land: CLIP_DURATIONS_SEC.land + 0.25,
  run_stop: CLIP_DURATIONS_SEC.run_stop + 0.25,
  swat: CLIP_DURATIONS_SEC.swat + 0.25,
  celebrate: CLIP_DURATIONS_SEC.happy_hop + 0.25,
  crouch: 1.5,
  hop_up: 2.0,
  pounce: 1.5,
  fall: 6.0,
  ground_walk: 12.0,
  perch_walk: 12.0,
});
const EMPTY_FX: readonly PetFxEvent[] = Object.freeze([]);
const ZERO_RECT: RectBox = Object.freeze({ x: 0, y: 0, w: 0, h: 0 });

/** Derives all cat geometry and movement speeds from `scale` (default 0.72). */
export function getCatDimensions(scale: number = DEFAULT_DESK_PET_SCALE, kind: PetKind = 'little-vivi'): CatDimensions {
  const s = clampDeskPetScale(scale);
  const geometry = builtInPetGeometry(kind);
  const m = PET_IDLE_BOUNDS_240[geometry].hitMarginPx;
  const hitbox = PET_HITBOX_240[geometry];
  const hitHalfW = Math.round(hitbox.halfW * s) + m;
  const hitTop = Math.round(hitbox.top * s) + m;
  const hitBottom = Math.round(hitbox.bottom * s) + m;
  const hitH = hitTop + hitBottom;
  return {
    scale: s,
    hitHalfW,
    hitTop,
    hitBottom,
    hitW: hitHalfW * 2,
    hitH,
    perchMinWidth: Math.max(48, Math.round(132 * s)),
    edgeMargin: Math.max(12, Math.round(32 * s)),
    groundEdgeMargin: Math.max(24, Math.round(60 * s)),
    maxJumpHeight: Math.round(hitH * 1.6),
    orbSitOffsetY: Math.max(2, Math.round(8 * s)),
    orbFanClearance: Math.round(190 * s),
    walkSpeed: gaitSpeedPx('walk', WALK_SPEED_PX, kind) * s,
    trotSpeed: gaitSpeedPx('trot', TROT_SPEED_PX, kind) * s,
    runSpeed: gaitSpeedPx('run', RUN_SPEED_PX, kind) * s,
    chaseSpeed: CHASE_SPEED_PX * s,
    watchRadius: WATCH_RADIUS_PX * s,
  };
}

const DEFAULT_CAT_DIMS = getCatDimensions(DEFAULT_DESK_PET_SCALE);
export const CAT_WIDTH_PX = DEFAULT_CAT_DIMS.hitW;
export const CAT_HEIGHT_PX = DEFAULT_CAT_DIMS.hitH;

function clamp(v: number, min: number, max: number): number {
  return max < min ? (min + max) / 2 : v < min ? min : v > max ? max : v;
}

/** Deterministic Mulberry32 PRNG step. */
function nextRng(state: PetBrainState): number {
  let t = (state.rngState += 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function rngRange(state: PetBrainState, min: number, max: number): number {
  return min + (max - min) * nextRng(state);
}

export function createInitialPetState(options?: {
  x?: number;
  y?: number;
  seed?: number;
  now?: number;
}): PetBrainState {
  const x = options?.x ?? 320;
  const y = options?.y ?? 760;
  return {
    mode: 'ground_idle',
    x,
    y,
    facing: 1,
    time: options?.now ?? 0,
    rngState: (options?.seed ?? 0x517cc1b7) | 0,

    modeTimer: 0,
    stateDuration: 5.0,
    noInteractionSec: 0,
    oneShotRemaining: 0,
    perchCooldownSec: 0,
    playCooldownSec: 0,
    idleVarietyCooldownSec: 0,
    peekCooldownSec: 0,
    wasRested: false,
    nextSitAction: 'look_around',

    walkTargetX: x,
    walkTargetY: null,
    hopStartX: x,
    hopStartY: y,
    hopTargetX: x,
    hopTargetY: y,
    hopElapsed: 0,
    hopDuration: 0.45,
    hopTargetWindowId: null,
    hopTargetOrb: false,
    hopLandOnFinish: false,
    fallVy: 0,
    fallVx: 0,
    fallShortHop: false,

    pounceStartX: x,
    pounceStartY: y,
    pounceTargetX: x,
    pounceElapsed: 0,
    pounceDuration: 0.55,
    pounceSource: 'cursor',

    toyActionCooldownSec: 0,
    eatTimer: 0,
    featherLurkSec: 0,
    featherPounceStreak: 0,
    featherPounceX: 0,
    featherPounceY: 0,
    crouchSource: 'cursor',

    perchedWindowId: null,
    perchedWinX: 0,
    perchedWinY: 0,
    ignoreFallWindowId: null,
    perchedOnOrb: false,
    perchedOrbX: 0,
    perchedOrbY: 0,
    rideGraceSec: 0,

    prevCursorX: 0,
    prevCursorY: 0,
    hasPrevCursor: false,
    cursorStillSec: 0,
    cursorSpeed: 0,
    lookYawDeg: 0,

    petZone: 'none',
    petClip: 'idle',
    tiltDeg: 0,
    tiltVel: 0,
    squash: 0,
    squashVel: 0,
    stretchPlaying: false,
    gait: 'walk',
    goal: null,
    shakeDir: 0,
    shakeSegStartX: 0,
    shakeExtremeX: 0,
    shakeCount: 0,
    shakeTimer: 0,
    shakeSegSec: 0,
    shakeSegMinY: 0,
    shakeSegMaxY: 0,
    ownerBed: false,
    focusSeen: false,
    lastFocusedWindowId: null,
    windowReactCooldownSec: 0,

    inBedId: null,
    bedLastX: 0,
    bedLastFeetY: 0,
    bedPurpose: 'awake',
    hopTargetBedId: null,
    hopFromBedId: null,
    bedVisitCooldownSec: 0,

    classifier: new PetGestureClassifier(),
    mood: new PetMood(),

    energy: INITIAL_NEEDS.energy,
    fullness: INITIAL_NEEDS.fullness,
    awakeSec: 0,
    sleepyStretched: false,
    foodDeclined: false,
    hungryCueSec: 0,
    jiggleSec: 0,
  };
}

function computeInteractiveRect(
  x: number,
  y: number,
  dims: CatDimensions = DEFAULT_CAT_DIMS,
): RectBox {
  return {
    x: Math.round(x - dims.hitHalfW),
    y: Math.round(y - dims.hitTop),
    w: dims.hitW,
    h: dims.hitH,
  };
}

function stepSpring(
  val: number,
  vel: number,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): [number, number] {
  const force = (target - val) * stiffness - vel * damping;
  const nextVel = vel + force * dt;
  const nextVal = val + nextVel * dt;
  return [nextVal, nextVel];
}

function orbCenterX(orb: OrbRectInput): number {
  return orb.x + orb.w / 2;
}

function orbTopY(orb: OrbRectInput, dims: CatDimensions): number {
  return orb.y + dims.orbSitOffsetY;
}

function currentSurfaceBounds(
  state: PetBrainState,
  segments: readonly PerchSegment[],
  workAreas: readonly WorkAreaRect[],
  orb: OrbRectInput | null,
  dims: CatDimensions,
): Surface {
  if (state.perchedOnOrb) {
    const orbSurf = orbSurface(orb, dims.orbSitOffsetY);
    if (orbSurf) return orbSurf;
  }
  if (state.perchedWindowId !== null) {
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (
        seg.windowId === state.perchedWindowId &&
        state.x >= seg.x1 - 8 &&
        state.x <= seg.x2 + 8
      ) {
        return {
          kind: 'window',
          y: seg.y,
          x1: seg.x1,
          x2: seg.x2,
          windowId: seg.windowId,
        };
      }
    }
  }
  const areas = normalizedWorkAreas(workAreas);
  const wa = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);
  return groundSurfaceForMonitor(wa);
}

function effectiveGroundMargin(wa: WorkAreaRect, dims: CatDimensions): number {
  return Math.min(dims.groundEdgeMargin, Math.max(dims.edgeMargin, wa.w * 0.25));
}

function relocateGroundIntoWorkAreas(
  state: PetBrainState,
  areas: readonly WorkAreaRect[],
  dims: CatDimensions,
): boolean {
  const wa = monitorAt(state.x, state.y, areas);
  if (!wa) {
    const target = nearestWorkArea(state.x, state.y, areas);
    const margin = effectiveGroundMargin(target, dims);
    state.x = clamp(state.x, target.x + margin, target.x + target.w - margin);
    state.eatTimer = 0;
    state.crouchSource = 'cursor';
    state.hopTargetOrb = false;
    state.hopTargetWindowId = null;
    state.hopLandOnFinish = false;
    state.perchedWindowId = null;
    state.perchedOnOrb = false;
    state.fallVx = 0;
    const groundY = target.y + target.h;
    if (state.y < groundY - 2) {
      state.y = Math.max(state.y, target.y + Math.min(dims.hitTop * 0.5, target.h * 0.5));
      state.mode = 'fall';
      state.fallVy = 0;
      return true;
    }
    if (state.y > groundY + 2) {
      state.y = Math.max(target.y, groundY - Math.min(36 * dims.scale, target.h * 0.25));
      state.mode = 'fall';
      state.fallVy = 0;
      return true;
    }
    state.y = groundY;
    state.mode = 'land';
    state.oneShotRemaining = 0.55;
    state.squash = -0.22;
    return true;
  }

  const groundY = wa.y + wa.h;
  if (state.y < groundY - 2) {
    state.mode = 'fall';
    state.fallVy = 0;
    state.fallVx = 0;
    return true;
  }
  state.y = groundY;
  return false;
}

interface ResolvedGroundGoal {
  targetWa: WorkAreaRect;
  firstSide: 'left' | 'right' | null;
  reachable: boolean;
  targetX: number;
}

function resolveReachableGroundTarget(
  currWa: WorkAreaRect,
  goalX: number,
  goalY: number | null,
  areas: readonly WorkAreaRect[],
  dims: CatDimensions,
): ResolvedGroundGoal {
  const reachable = reachableMonitorsFrom(currWa, areas, dims.maxJumpHeight);
  let destWa: WorkAreaRect;
  if (goalY !== null) {
    destWa = monitorAt(goalX, goalY, areas) ?? nearestWorkArea(goalX, goalY, areas);
  } else if (goalX >= currWa.x && goalX <= currWa.x + currWa.w) {
    destWa = currWa;
  } else {
    const side: 'left' | 'right' = goalX > currWa.x + currWa.w ? 'right' : 'left';
    destWa = edgeNeighbor(currWa, side, areas) ?? nearestWorkArea(goalX, currWa.y + currWa.h, areas);
  }

  if (destWa === currWa) {
    const margin = effectiveGroundMargin(currWa, dims);
    const hasLeft = edgeNeighbor(currWa, 'left', areas) !== null;
    const hasRight = edgeNeighbor(currWa, 'right', areas) !== null;
    const minX = currWa.x + (hasLeft ? dims.edgeMargin : margin);
    const maxX = currWa.x + currWa.w - (hasRight ? dims.edgeMargin : margin);
    const clampedX = clamp(goalX, minX, maxX);
    const hitBlockedEdge = (!hasLeft && goalX < currWa.x + margin) || (!hasRight && goalX > currWa.x + currWa.w - margin);
    return {
      targetWa: currWa,
      firstSide: null,
      reachable: !hitBlockedEdge,
      targetX: clampedX,
    };
  }

  const firstSide = reachable.get(destWa);
  if (firstSide) {
    return {
      targetWa: destWa,
      firstSide,
      reachable: true,
      targetX: goalX,
    };
  }

  // Unreachable destination: pick the nearest reachable edge/point toward (goalX, goalY).
  let bestWa = currWa;
  let bestX = currWa.x;
  let bestDist = Infinity;
  const refY = goalY ?? currWa.y + currWa.h;
  reachable.forEach((_side, m) => {
    const mMargin = effectiveGroundMargin(m, dims);
    const tx = clamp(goalX, m.x + mMargin, m.x + mMargin > m.x + m.w - mMargin ? m.x + mMargin : m.x + m.w - mMargin);
    const d = Math.hypot(goalX - tx, refY - (m.y + m.h));
    if (d < bestDist) {
      bestDist = d;
      bestWa = m;
      bestX = tx;
    }
  });
  return {
    targetWa: bestWa,
    firstSide: reachable.get(bestWa) ?? null,
    reachable: false,
    targetX: bestX,
  };
}

function stepGroundEdgeMove(
  state: PetBrainState,
  goalX: number,
  goalY: number | null,
  speed: number,
  areas: readonly WorkAreaRect[],
  dims: CatDimensions,
  dt: number,
  opts: { isFollowTarget: boolean; onArrive: (reachable: boolean) => void },
): void {
  const currWa = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);
  const currGroundY = currWa.y + currWa.h;
  const margin = effectiveGroundMargin(currWa, dims);
  const leftStopX = currWa.x + margin;
  const rightStopX = currWa.x + currWa.w - margin;

  const resolved = resolveReachableGroundTarget(currWa, goalX, goalY, areas, dims);
  if (resolved.firstSide === null) {
    const clampedTarget = clamp(resolved.targetX, leftStopX, rightStopX);
    const dx = clampedTarget - state.x;
    if (Math.abs(dx) > 2) {
      state.facing = dx >= 0 ? 1 : -1;
      const move = Math.min(Math.abs(dx), speed * dt) * state.facing;
      state.x += move;
    } else {
      state.x = clampedTarget;
      if (!resolved.reachable && !opts.isFollowTarget) {
        // Blocked edge (no neighbour or too high) while wandering -> turn around
        state.facing = (goalX >= state.x ? -1 : 1) as -1 | 1;
        state.mode = 'ground_idle';
        state.modeTimer = 0;
        state.stateDuration = rngRange(state, 2.5, 5.5);
      } else {
        if (!resolved.reachable) {
          state.facing = goalX >= state.x ? 1 : -1;
        }
        opts.onArrive(resolved.reachable);
      }
    }
    return;
  }

  const side = resolved.firstSide;
  const dir: -1 | 1 = side === 'right' ? 1 : -1;
  const nb = edgeNeighbor(currWa, side, areas);
  if (!nb) {
    const stopX = side === 'right' ? rightStopX : leftStopX;
    state.x = clamp(state.x, leftStopX, stopX);
    state.facing = (-dir) as -1 | 1;
    state.mode = 'ground_idle';
    state.modeTimer = 0;
    return;
  }

  const nbGroundY = nb.y + nb.h;
  const rise = currGroundY - nbGroundY;
  state.facing = dir;

  if (rise > 2) {
    // Higher reachable neighbour: walk to launch point -> crouch -> hop_up -> land
    const launchX = side === 'right' ? currWa.x + currWa.w - dims.edgeMargin : currWa.x + dims.edgeMargin;
    const dx = launchX - state.x;
    const atLaunch = dir === 1 ? state.x >= launchX - 2 : state.x <= launchX + 2;
    if (!atLaunch) {
      const move = Math.min(Math.abs(dx), speed * dt) * Math.sign(dx);
      state.x += move;
      return;
    }
    state.x = launchX;
    state.mode = 'crouch';
    state.crouchSource = 'edge_jump';
    state.modeTimer = 0;
    const nbMargin = effectiveGroundMargin(nb, dims);
    state.hopTargetX = clamp(
      side === 'right' ? nb.x + nbMargin : nb.x + nb.w - nbMargin,
      nb.x + dims.edgeMargin,
      nb.x + nb.w - dims.edgeMargin,
    );
    state.hopTargetY = nbGroundY;
    state.hopLandOnFinish = true;
    return;
  }

  const nextX = state.x + dir * speed * dt;
  const crossed = side === 'right' ? nextX > currWa.x + currWa.w : nextX < currWa.x;
  if (rise < -2) {
    // Lower neighbour: walk over the edge and fall cleanly (short drops use hop_down clip)
    if (crossed) {
      const landedX = side === 'right' ? Math.max(nextX, nb.x + 2) : Math.min(nextX, nb.x + nb.w - 2);
      state.x = clamp(landedX, nb.x + 2, nb.x + nb.w - 2);
      const dropHeight = nbGroundY - currGroundY;
      state.mode = 'fall';
      state.modeTimer = 0;
      state.fallVy = 0;
      state.fallVx = dir * speed * 0.7;
      state.fallShortHop = dropHeight > 4 && dropHeight <= dims.maxJumpHeight;
    } else {
      state.x = nextX;
    }
    return;
  }

  // Same height: walk straight across, no snap
  if (crossed) {
    const landedX = side === 'right' ? Math.max(nextX, nb.x + 1) : Math.min(nextX, nb.x + nb.w - 1);
    state.x = clamp(landedX, nb.x + 1, nb.x + nb.w - 1);
    state.y = nbGroundY;
  } else {
    state.x = nextX;
  }
}

/**
 * Choose walk / trot / run from how far she still has to go. Hysteresis keeps her from
 * flickering between gaits; `maxGait` caps it (wandering never breaks into a run).
 */
function updateGait(
  state: PetBrainState,
  remainingPx: number,
  dims: CatDimensions,
  maxGait: PetGait = 'run',
  purposeful = false,
): void {
  const s = dims.scale;
  const d = Math.abs(remainingPx);
  let g: PetGait = state.gait;
  if (g === 'run') {
    // With a braking clip she runs right up to the target and plays run_stop; without one
    // she eases down to a walk just before arriving.
    if (!CLIP_DURATION_MAP.run_stop && d < RUN_EXIT_PX * s) g = 'walk';
  } else if (g === 'trot') {
    if (d >= RUN_ENTER_PX * s) g = 'run';
    else if (d < TROT_EXIT_PX * s) g = 'walk';
  } else if (d >= RUN_ENTER_PX * s) {
    g = 'run';
  } else if (d >= TROT_ENTER_PX * s) {
    g = 'trot';
  }
  // Heading for something she wants (cursor, toy, food): trot unless it's a step away.
  if (purposeful && g === 'walk' && d >= TROT_EXIT_PX * s) g = 'trot';
  if (maxGait === 'walk') g = 'walk';
  else if (maxGait === 'trot' && g === 'run') g = 'trot';
  state.gait = g;
}

function gaitSpeed(state: PetBrainState, dims: CatDimensions): number {
  return state.gait === 'run' ? dims.runSpeed : state.gait === 'trot' ? dims.trotSpeed : dims.walkSpeed;
}

/** Track horizontal direction reversals of the cursor; true once on a completed shake. */
function detectMouseShake(state: PetBrainState, input: PetBrainInput, dt: number): boolean {
  if (state.shakeCount > 0) {
    state.shakeTimer += dt;
    if (state.shakeTimer > SHAKE_WINDOW_SEC) {
      state.shakeCount = 0;
      state.shakeTimer = 0;
    }
  }
  const c = input.cursor;
  if (!c) {
    state.shakeDir = 0;
    state.shakeCount = 0;
    return false;
  }
  const resetSeg = () => { state.shakeSegSec = 0; state.shakeSegMinY = c.y; state.shakeSegMaxY = c.y; };
  if (state.shakeDir === 0) {
    state.shakeDir = 1;
    state.shakeSegStartX = c.x;
    state.shakeExtremeX = c.x;
    resetSeg();
    return false;
  }
  state.shakeSegSec += dt;
  if (c.y < state.shakeSegMinY) state.shakeSegMinY = c.y;
  if (c.y > state.shakeSegMaxY) state.shakeSegMaxY = c.y;
  const dir = state.shakeDir;
  if ((c.x - state.shakeExtremeX) * dir >= 0) {
    state.shakeExtremeX = c.x; // still moving the same way (or still)
    return false;
  }
  // Moved back against the current direction by more than a jitter: a reversal.
  if (Math.abs(c.x - state.shakeExtremeX) < 8) return false;
  const swing = Math.abs(state.shakeExtremeX - state.shakeSegStartX);
  const quick = state.shakeSegSec <= SHAKE_MAX_SWING_SEC;
  const level = state.shakeSegMaxY - state.shakeSegMinY <= swing * SHAKE_MAX_VERTICAL_RATIO;
  if (swing >= SHAKE_MIN_SWING_PX && quick && level) {
    if (state.shakeCount === 0) state.shakeTimer = 0;
    state.shakeCount += 1;
  } else {
    state.shakeCount = 0;
    state.shakeTimer = 0;
  }
  state.shakeDir = (-dir) as -1 | 1;
  state.shakeSegStartX = state.shakeExtremeX;
  state.shakeExtremeX = c.x;
  resetSeg();
  if (state.shakeCount >= SHAKE_REVERSALS) {
    state.shakeCount = 0;
    state.shakeTimer = 0;
    return true;
  }
  return false;
}

const SLEEPY_MODES: ReadonlySet<PetModeState> = new Set<PetModeState>(['lie_down', 'sleep', 'nap', 'wake_up', 'orb_nap']);

function noticeFocusedWindowChange(
  state: PetBrainState,
  input: PetBrainInput,
  segments: readonly PerchSegment[],
  areas: readonly WorkAreaRect[],
): void {
  const focused = input.windows.find((w) => w.focused) ?? null;
  const id = focused ? focused.id : null;
  if (!state.focusSeen) {
    state.focusSeen = true;
    state.lastFocusedWindowId = id;
    return;
  }
  if (id === null || id === state.lastFocusedWindowId || !focused) {
    state.lastFocusedWindowId = id;
    return;
  }
  // Temporarily busy: keep the change pending and react once free (if it is still focused).
  if (state.windowReactCooldownSec > 0 || state.mode === 'held' || state.mode === 'petted') return;
  state.lastFocusedWindowId = id;
  const busyWithToy = Boolean(input.toy && (input.toy.kind !== 'yarn' || input.toy.interested || input.toy.dragging));
  if (
    input.focusRunning ||
    !input.settings.perchOnWindows ||
    input.settings.quiet ||
    input.settings.rested ||
    busyWithToy ||
    state.mode === 'prop' ||
    state.propVisit != null ||
    state.inBedId != null ||
    state.goal?.kind === 'call' ||
    (state.goal?.kind === 'bed' && state.goal.purpose === 'nap') ||
    SLEEPY_MODES.has(state.mode) ||
    state.perchedWindowId === id ||
    focused.w < 200 ||
    focused.h < 120
  ) {
    return;
  }
  // Already perched on a window on the same screen as a perchable target: the normal
  // window-to-window hop (with its debounce) handles it.
  if (state.perchedWindowId !== null) {
    const hereWa = monitorAt(state.x, state.y, areas);
    if (segments.some((s) => s.windowId === id && monitorAt(clamp(state.x, s.x1, s.x2), s.y, areas) === hereWa)) return;
  }
  state.goal = { kind: 'window', x: focused.x + focused.w / 2, y: focused.y + focused.h / 2, windowId: id, elapsed: 0 };
  state.windowReactCooldownSec = WINDOW_REACT_COOLDOWN_SEC;
}

function stepGoal(
  state: PetBrainState,
  input: PetBrainInput,
  segments: readonly PerchSegment[],
  areas: readonly WorkAreaRect[],
  dims: CatDimensions,
  dt: number,
  pushFx: (fx: PetFxEvent) => void,
): void {
  const goal = state.goal!;
  const elapsed = goal.elapsed + dt;
  const done = () => {
    state.goal = null;
  };
  if (elapsed > GOAL_TIMEOUT_SEC) {
    done();
    state.modeTimer = 0;
    if (goal.kind === 'bed') {
      // Couldn't get to the bed: don't keep trying; a sleepy cat naps where she is.
      state.bedVisitCooldownSec = BED_VISIT_COOLDOWN_SEC;
      if (goal.purpose === 'nap') {
        state.mode = 'lie_down';
        state.oneShotRemaining = CLIP_DURATIONS_SEC.lie_down;
        return;
      }
    }
    state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
    return;
  }
  state.goal = { ...goal, elapsed };

  // Resolve the target point on the ground of the target screen.
  let tx: number;
  let targetWa: WorkAreaRect;
  let seg: PerchSegment | null = null;
  let bed: PetBedInput | null = null;
  if (goal.kind === 'bed') {
    bed = findBed(input, goal.bedId);
    if (!bed || state.inBedId === bed.id) {
      done();
      return;
    }
    targetWa = monitorAt(bed.x, bed.y - 1, areas) ?? nearestWorkArea(bed.x, bed.y, areas);
    // Stop just beside the bed on the side she comes from, then hop in.
    const fromSide = state.x <= bed.x ? -1 : 1;
    tx = bed.x + fromSide * (bed.halfW + dims.hitHalfW * 0.1);
  } else if (goal.kind === 'window') {
    const win = input.windows.find((w) => w.id === goal.windowId);
    if (!win) {
      done();
      return;
    }
    const cx = win.x + win.w / 2;
    targetWa = monitorAt(cx, win.y + win.h / 2, areas) ?? nearestWorkArea(cx, win.y + win.h / 2, areas);
    for (const s of segments) {
      if (s.windowId !== goal.windowId) continue;
      if (monitorAt((s.x1 + s.x2) / 2, s.y, areas) !== targetWa) continue;
      if (!seg || Math.abs((s.x1 + s.x2) / 2 - cx) < Math.abs((seg.x1 + seg.x2) / 2 - cx)) seg = s;
    }
    const center = seg ? (seg.x1 + seg.x2) / 2 : cx;
    tx = center + peerTargetOffset(input, dims, center, win.y + win.h / 2);
  } else if (goal.kind === 'peer' && goal.windowId !== null) {
    // A partner on a window top: walk under it and hop up beside her.
    for (const s of segments) {
      if (s.windowId !== goal.windowId) continue;
      if (!seg || Math.abs(clamp(goal.x, s.x1, s.x2) - goal.x) < Math.abs(clamp(goal.x, seg.x1, seg.x2) - goal.x)) seg = s;
    }
    if (!seg) {
      done();
      state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
      state.modeTimer = 0;
      return;
    }
    targetWa = monitorAt(clamp(goal.x, seg.x1, seg.x2), seg.y, areas) ?? nearestWorkArea(goal.x, seg.y, areas);
    tx = clamp(goal.x, seg.x1 + dims.hitHalfW, Math.max(seg.x1 + dims.hitHalfW, seg.x2 - dims.hitHalfW));
  } else if (goal.kind === 'peer') {
    targetWa = monitorAt(goal.x, goal.y - 1, areas) ?? nearestWorkArea(goal.x, goal.y, areas);
    tx = goal.x;
  } else {
    targetWa = monitorAt(goal.x, goal.y, areas) ?? nearestWorkArea(goal.x, goal.y, areas);
    tx = goal.x;
  }
  const margin = effectiveGroundMargin(targetWa, dims);
  tx = clamp(tx, targetWa.x + margin, Math.max(targetWa.x + margin, targetWa.x + targetWa.w - margin));
  const groundY = targetWa.y + targetWa.h;
  if (seg && goal.kind !== 'peer' && input.others?.length && (tx < seg.x1 + dims.hitHalfW || tx > seg.x2 - dims.hitHalfW)) {
    // A narrow window may fit only the first pet; others wait beside it on
    // the floor instead of collapsing their spaced targets onto one ledge.
    seg = null;
  }

  // On a window or the orb: get down first; the goal resumes after landing.
  if (state.perchedWindowId !== null || state.perchedOnOrb) {
    if (goal.kind === 'window' && state.perchedWindowId === goal.windowId) {
      done();
      return;
    }
    if (goal.kind === 'peer' && seg && state.perchedWindowId === goal.windowId) {
      // Already on her window top: stroll along it to her.
      done();
      state.walkTargetX = tx;
      state.walkTargetY = null;
      state.mode = 'perch_walk';
      state.modeTimer = 0;
      return;
    }
    state.ignoreFallWindowId = state.perchedWindowId;
    state.perchedWindowId = null;
    state.perchedOnOrb = false;
    enterFall(state, input, areas, dims);
    return;
  }

  const hereWa = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);
  const otherScreen = hereWa !== targetWa;
  if (state.mode !== 'go_to') state.gait = 'walk';
  state.mode = 'go_to';
  // Far is far: she runs to another screen. A bed trip is unhurried otherwise.
  updateGait(
    state,
    otherScreen ? Math.max(Math.abs(tx - state.x), RUN_ENTER_PX * dims.scale) : tx - state.x,
    dims,
    goal.kind === 'peer' && input.settings.quiet ? 'walk' : 'run',
    goal.kind !== 'bed',
  );

  let arrived = false;
  stepGroundEdgeMove(state, tx, groundY, gaitSpeed(state, dims), areas, dims, dt, {
    isFollowTarget: true,
    onArrive: () => {
      arrived = true;
    },
  });
  // An edge jump or drop to the next screen took over; the goal continues after it.
  if (!arrived || state.mode !== 'go_to') return;

  const nowWa = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);
  if (bed) {
    // Beside the bed (or as close as she can walk): hop in. Another screen = one big leap into it.
    done();
    startBedHop(state, bed, goal.purpose ?? 'sit');
    return;
  }
  if (nowWa !== targetWa) {
    // That screen can't be walked to (too high, above/below, or a gap): one big leap down onto it.
    const dist = Math.hypot(tx - state.x, groundY - state.y);
    state.hopStartX = state.x;
    state.hopStartY = state.y;
    state.hopTargetX = tx;
    state.hopTargetY = groundY;
    state.hopElapsed = 0;
    state.hopDuration = clamp(0.45 + dist * 0.0004, 0.45, 1.25);
    state.hopTargetWindowId = null;
    state.hopTargetOrb = false;
    state.hopLandOnFinish = true;
    state.facing = tx >= state.x ? 1 : -1;
    state.mode = 'hop_up';
    state.modeTimer = 0;
    return;
  }

  // Arrived.
  const wasRunning = state.gait === 'run';
  done();
  state.modeTimer = 0;
  state.stretchPlaying = false;
  if (goal.kind === 'peer' && !seg) {
    // Beside her on the floor: face her and settle; the director starts something.
    if (goal.faceX !== undefined && Math.abs(goal.faceX - state.x) > 1) state.facing = goal.faceX >= state.x ? 1 : -1;
    state.mode = wasRunning && CLIP_DURATION_MAP.run_stop ? 'run_stop' : 'ground_idle';
    state.oneShotRemaining = state.mode === 'run_stop' ? CLIP_DURATIONS_SEC.run_stop : 0;
    state.stateDuration = 4;
    return;
  }
  if (goal.kind === 'call') {
    if (goal.source === 'shake') state.shakeCallEvent = 'arrived';
    if (input.cursor) state.facing = input.cursor.x >= state.x ? 1 : -1;
    state.mode = 'celebrate';
    state.oneShotRemaining = 0.72;
    pushFx({ kind: 'heart', x: state.x, y: state.y - dims.hitH * 0.85, count: 2 });
    return;
  }
  if (seg) {
    // Hop up onto the window you clicked.
    state.hopStartX = state.x;
    state.hopStartY = state.y;
    state.hopTargetX = clamp(state.x, seg.x1 + dims.edgeMargin, seg.x2 - dims.edgeMargin);
    state.hopTargetY = seg.y;
    state.hopElapsed = 0;
    state.hopDuration = clamp(0.45 + Math.abs(seg.y - state.y) * 0.0004, 0.45, 0.85);
    state.hopTargetWindowId = seg.windowId;
    state.hopTargetOrb = false;
    state.hopLandOnFinish = false;
    state.facing = state.hopTargetX >= state.x ? 1 : -1;
    state.perchCooldownSec = PERCH_DEBOUNCE_SECONDS;
    state.mode = 'hop_up';
    return;
  }
  // No free top edge (maximized): sit under it and look around at it.
  if (wasRunning && CLIP_DURATION_MAP.run_stop) {
    state.mode = 'run_stop';
    state.oneShotRemaining = CLIP_DURATIONS_SEC.run_stop;
    return;
  }
  state.nextSitAction = 'look_around';
  state.mode = 'sit_down';
  state.oneShotRemaining = CLIP_DURATIONS_SEC.sit_down;
}

/** Modes in which she takes a social approach hint (a subset of GOAL_FREE_MODES: awake and settled). */
const APPROACH_FREE_MODES: ReadonlySet<PetModeState> = new Set<PetModeState>([
  'ground_idle', 'sit', 'perch_sit', 'ground_walk', 'perch_walk', 'watch_cursor',
]);

/** Modes she can leave to follow a goal (not airborne, held, eating, mid-pounce or asleep). */
const GOAL_FREE_MODES: ReadonlySet<PetModeState> = new Set<PetModeState>([
  'ground_idle', 'sit', 'perch_sit', 'ground_walk', 'perch_walk', 'watch_cursor', 'chase', 'go_to',
  'sit_down', 'groom', 'scratch_ear', 'look_around', 'peek_down', 'stand_up', 'run_stop',
]);

/** Leap from where she stands onto the orb top. Long cross-screen leaps take a bit longer. */
function startOrbHop(state: PetBrainState, targetOrbX: number, targetOrbY: number): void {
  const dist = Math.hypot(targetOrbX - state.x, targetOrbY - state.y);
  state.perchedWindowId = null;
  state.hopStartX = state.x;
  state.hopStartY = state.y;
  state.hopTargetX = targetOrbX;
  state.hopTargetY = targetOrbY;
  state.hopElapsed = 0;
  state.hopDuration = clamp(0.45 + dist * 0.0004, 0.45, 1.25);
  state.hopTargetWindowId = null;
  state.hopTargetOrb = true;
  state.hopLandOnFinish = false;
  state.facing = targetOrbX >= state.x ? 1 : -1;
  state.mode = 'hop_up';
  state.modeTimer = 0;
}

function computeAvoidOrbX(
  orb: OrbRectInput,
  surface: Surface,
  catX: number,
  dims: CatDimensions,
): number {
  const leftSpot = orb.x - dims.orbFanClearance;
  const rightSpot = orb.x + orb.w + dims.orbFanClearance;
  const margin = dims.edgeMargin;
  const fitsLeft = leftSpot >= surface.x1 + margin;
  const fitsRight = rightSpot <= surface.x2 - margin;
  const preferLeft = catX <= orbCenterX(orb);
  const spotX = preferLeft ? (fitsLeft ? leftSpot : rightSpot) : (fitsRight ? rightSpot : leftSpot);
  return clamp(spotX, surface.x1 + margin, surface.x2 - margin);
}

function enterFall(
  state: PetBrainState,
  input: PetBrainInput,
  areas: readonly WorkAreaRect[],
  dims: CatDimensions,
  fallVx = 0,
  fallVy = 0,
): void {
  const fallWindows =
    state.ignoreFallWindowId !== null
      ? input.windows.filter((w) => w.id !== state.ignoreFallWindowId)
      : input.windows;
  const orbLanding = input.focusRunning && input.orb && !input.orb.open ? input.orb : null;
  const below = nearestSurfaceBelow(
    state.x,
    state.y,
    fallWindows,
    areas,
    dims.perchMinWidth,
    orbLanding,
    dims.orbSitOffsetY,
  );
  const dropHeight = Math.max(0, below.y - state.y);
  state.mode = 'fall';
  state.modeTimer = 0;
  state.fallVy = fallVy;
  state.fallVx = fallVx;
  state.fallShortHop = dropHeight > 4 && dropHeight <= dims.maxJumpHeight;
}

function isNearPerchEnd(
  x: number,
  surface: Surface,
  dims: CatDimensions,
): { near: boolean; side: -1 | 1 } {
  if (surface.kind !== 'window' && surface.kind !== 'orb') {
    return { near: false, side: 1 };
  }
  const span = surface.x2 - surface.x1;
  const minRequiredSpan = Math.max(dims.perchMinWidth, dims.edgeMargin * 2 + 24 * dims.scale);
  if (span < minRequiredSpan) {
    return { near: false, side: 1 };
  }
  const leftEdge = surface.x1 + dims.edgeMargin;
  const rightEdge = surface.x2 - dims.edgeMargin;
  const band = Math.min(28 * dims.scale, (rightEdge - leftEdge) * 0.28);
  if (x <= leftEdge + band) {
    return { near: true, side: -1 };
  }
  if (x >= rightEdge - band) {
    return { near: true, side: 1 };
  }
  return { near: false, side: 1 };
}

function descendFromOrb(
  state: PetBrainState,
  input: PetBrainInput,
  dims: CatDimensions,
): boolean {
  state.perchedOnOrb = false;
  const below = nearestSurfaceBelow(
    state.x,
    state.y,
    input.windows,
    input.workAreas,
    dims.perchMinWidth,
    null,
    dims.orbSitOffsetY,
  );
  if (state.y < below.y - 4) {
    const dropHeight = below.y - state.y;
    state.mode = 'fall';
    state.modeTimer = 0;
    state.fallVy = 0;
    state.fallVx = 0;
    state.fallShortHop = dropHeight > 4 && dropHeight <= dims.maxJumpHeight;
    return true;
  }
  state.y = below.y;
  state.x = clamp(state.x, below.x1 + dims.edgeMargin, below.x2 - dims.edgeMargin);
  if (below.kind === 'window' && below.windowId !== undefined) {
    const win = input.windows.find((w) => w.id === below.windowId);
    if (win) {
      state.perchedWindowId = win.id;
      state.perchedWinX = win.x;
      state.perchedWinY = win.y;
    }
    state.mode = 'perch_sit';
  } else {
    state.perchedWindowId = null;
    state.mode = 'ground_idle';
  }
  state.modeTimer = 0;
  state.stateDuration = rngRange(state, 3, 6);
  return false;
}

function pickBestPerchSegment(
  state: PetBrainState,
  segments: readonly PerchSegment[],
): PerchSegment | null {
  if (segments.length === 0) return null;
  let best: PerchSegment | null = null;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg.windowId === state.perchedWindowId) continue;
    if (seg.focused) {
      return seg;
    }
    if (!best || seg.z < best.z) {
      best = seg;
    }
  }
  return best;
}

function resolveClipAndYaw(state: PetBrainState): {
  clip: PetClipName;
  loop: boolean;
  yawMode: PetYawMode;
} {
  switch (state.mode) {
    case 'social': {
      const action = state.socialAction;
      return {
        clip: action?.do === 'play' ? action.clip : action?.do === 'go_to' && !state.socialBeatDone ? state.gait : 'idle',
        loop: action?.do === 'play' ? !!action.loop : true,
        yawMode: action && 'yaw' in action && action.yaw ? action.yaw : 'profile',
      };
    }
    case 'ground_idle':
    case 'perch_sit':
    case 'ride':
    case 'watch_cursor':
      return { clip: 'idle', loop: true, yawMode: 'three_quarter' };
    case 'sit':
      return {
        clip: state.stretchPlaying ? 'stretch' : 'idle',
        loop: !state.stretchPlaying,
        yawMode: 'three_quarter',
      };
    case 'sit_down':
      return { clip: 'sit_down', loop: false, yawMode: 'three_quarter' };
    case 'groom':
      return { clip: 'groom', loop: true, yawMode: 'three_quarter' };
    case 'scratch_ear':
      return { clip: 'scratch_ear', loop: false, yawMode: 'three_quarter' };
    case 'look_around':
      return { clip: 'look_around', loop: true, yawMode: 'three_quarter' };
    case 'stand_up':
      return { clip: 'stand_up', loop: false, yawMode: 'three_quarter' };
    case 'peek_down':
      return { clip: 'peek_down', loop: true, yawMode: 'three_quarter' };
    case 'perch_walk':
      return { clip: 'walk', loop: true, yawMode: 'profile' };
    case 'ground_walk':
    case 'chase':
    case 'go_to':
    case 'orb_attend':
      return { clip: state.gait, loop: true, yawMode: 'profile' };
    case 'run_stop':
      return { clip: 'run_stop', loop: false, yawMode: 'profile' };
    case 'lie_down':
      return { clip: 'lie_down', loop: false, yawMode: 'three_quarter' };
    case 'sleep':
    case 'nap':
      return { clip: 'sleep', loop: true, yawMode: 'three_quarter' };
    case 'wake_up':
      return { clip: 'wake_up', loop: false, yawMode: 'three_quarter' };
    case 'orb_nap':
      return state.modeTimer < CLIP_DURATIONS_SEC.lie_down
        ? { clip: 'lie_down', loop: false, yawMode: 'three_quarter' }
        : { clip: 'sleep', loop: true, yawMode: 'three_quarter' };
    case 'crouch':
      return { clip: 'crouch_wiggle', loop: true, yawMode: 'profile' };
    case 'pounce':
      return { clip: 'pounce', loop: false, yawMode: 'profile' };
    case 'swat':
      return state.nudgeBoat
        ? { clip: 'boop', loop: false, yawMode: 'profile' }
        : { clip: 'swat', loop: false, yawMode: 'three_quarter' };
    case 'eat':
      return { clip: 'eat', loop: true, yawMode: 'three_quarter' };
    case 'hop_up':
      return { clip: 'jump_up', loop: false, yawMode: 'profile' };
    case 'land_ledge':
      return { clip: 'land_ledge', loop: false, yawMode: 'profile' };
    case 'celebrate':
      return state.jiggleSec > 0
        ? { clip: 'crouch_wiggle', loop: true, yawMode: 'profile' }
        : { clip: 'happy_hop', loop: false, yawMode: 'three_quarter' };
    case 'fall':
      return state.fallShortHop
        ? { clip: 'hop_down', loop: false, yawMode: 'profile' }
        : { clip: 'idle', loop: true, yawMode: 'three_quarter' };
    case 'land':
      return { clip: 'land', loop: false, yawMode: 'three_quarter' };
    case 'held':
      return { clip: 'held', loop: true, yawMode: 'held' };
    case 'petted':
      return {
        clip: state.petClip,
        loop: state.petClip !== 'boop',
        yawMode: 'three_quarter',
      };
    case 'hidden':
    default:
      return { clip: 'idle', loop: true, yawMode: 'three_quarter' };
  }
}

/** The bed whose front rim should cover her: the one she is in, or hopping into / out of (low half of the arc). */
function visibleBedId(state: PetBrainState): string | null {
  if (state.mode === 'hidden') return null;
  if (state.inBedId !== null) return state.inBedId;
  if (state.mode === 'hop_up') {
    const t = state.hopElapsed / Math.max(0.05, state.hopDuration);
    if (state.hopTargetBedId !== null && t > 0.6) return state.hopTargetBedId;
    if (state.hopFromBedId !== null && t < 0.4) return state.hopFromBedId;
  }
  return null;
}

function findBed(input: PetBrainInput, id: string | null | undefined): PetBedInput | null {
  if (id === null || id === undefined) return null;
  return input.beds?.find((b) => b.id === id) ?? input.props?.find((p) => p.id === id && p.behaviour === 'perch' &&
    !perchBlocked(p, getCatDimensions(input.catScale ?? input.settings.scale, input.kind ?? input.settings.pets[0]?.kind))) ?? null;
}

/** The bed she would go to: one on her own screen first, then the nearest. */
function pickBed(state: PetBrainState, input: PetBrainInput, areas: readonly WorkAreaRect[]): PetBedInput | null {
  const beds = input.beds;
  if (!beds || beds.length === 0) return null;
  const hereWa = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);
  let best: PetBedInput | null = null;
  let bestCost = Infinity;
  for (const b of beds) {
    const sameScreen = monitorAt(b.x, b.y - 1, areas) === hereWa;
    const cost = Math.hypot(b.x - state.x, b.y - state.y) + (sameScreen ? 0 : 5000);
    if (cost < bestCost) {
      bestCost = cost;
      best = b;
    }
  }
  return best;
}

/** Hop from where she stands into a bed (lands sitting in the middle). */
function startBedHop(state: PetBrainState, bed: PetBedInput, purpose: 'nap' | 'sit'): void {
  const dist = Math.hypot(bed.x - state.x, bed.feetY - state.y);
  state.perchedWindowId = null;
  state.perchedOnOrb = false;
  state.hopStartX = state.x;
  state.hopStartY = state.y;
  state.hopTargetX = bed.x;
  state.hopTargetY = bed.feetY;
  state.hopElapsed = 0;
  state.hopDuration = clamp(0.5 + dist * 0.0004, 0.5, 1.25);
  state.hopTargetWindowId = null;
  state.hopTargetOrb = false;
  state.hopTargetBedId = bed.id;
  state.hopFromBedId = null;
  state.hopLandOnFinish = false;
  state.bedPurpose = purpose;
  state.ownerBed = false;
  state.facing = bed.x >= state.x ? 1 : -1;
  state.mode = 'hop_up';
  state.modeTimer = 0;
  state.stretchPlaying = false;
}

/** Hop out of the bed onto the floor beside it, on the side of `towardX` when given. */
function leaveBed(
  state: PetBrainState,
  bed: PetBedInput,
  areas: readonly WorkAreaRect[],
  dims: CatDimensions,
  towardX?: number,
): void {
  const wa = monitorAt(bed.x, bed.y - 1, areas) ?? nearestWorkArea(bed.x, bed.y, areas);
  const margin = effectiveGroundMargin(wa, dims);
  let side: -1 | 1 = towardX !== undefined ? (towardX >= bed.x ? 1 : -1) : state.facing;
  const offset = bed.halfW + dims.hitHalfW * 0.25;
  if (bed.x + side * offset > wa.x + wa.w - margin || bed.x + side * offset < wa.x + margin) side = (-side) as -1 | 1;
  const tx = clamp(bed.x + side * offset, wa.x + margin, wa.x + wa.w - margin);
  state.inBedId = null;
  state.ownerBed = false;
  state.bedPurpose = 'awake';
  state.bedVisitCooldownSec = Math.max(state.bedVisitCooldownSec, BED_VISIT_COOLDOWN_SEC);
  state.hopStartX = state.x;
  state.hopStartY = state.y;
  state.hopTargetX = tx;
  state.hopTargetY = bed.y;
  state.hopElapsed = 0;
  state.hopDuration = 0.5;
  state.hopTargetWindowId = null;
  state.hopTargetOrb = false;
  state.hopTargetBedId = null;
  state.hopFromBedId = bed.id;
  state.hopLandOnFinish = true;
  state.facing = side;
  state.mode = 'hop_up';
  state.modeTimer = 0;
  state.stretchPlaying = false;
}

function buildOutput(
  state: PetBrainState,
  fx: readonly PetFxEvent[],
  dims: CatDimensions = DEFAULT_CAT_DIMS,
  toyReaction: PetToyReaction | null = null,
): PetBrainOutput {
  const hidden = state.mode === 'hidden';
  const resolved = resolveClipAndYaw(state);
  const visit = state.mode === 'prop' ? state.propVisit : undefined;
  const visitBeat = visit?.beats?.[visit.beat];
  const visitLoop = visitBeat
    ? (visitBeat.do === 'go_to' ? true : visitBeat.do === 'play' ? !!visitBeat.loop : false)
    : visit
      ? (visit.clip === 'walk' || visit.clip === 'trot' || visit.clip === 'run' || visit.clip === 'idle' || visit.clip === 'eat')
      : false;
  const { clip, loop, yawMode } = visit?.waitingForLid
    ? { clip: 'idle' as const, loop: true, yawMode: 'three_quarter' as const }
    : visit ? { clip: visit.clip, loop: visitLoop, yawMode: visit.yaw } : resolved;
  const socialInPropId = state.mode === 'social' && state.socialAction && 'inPropId' in state.socialAction
    ? state.socialAction.inPropId ?? null
    : null;
  const bedVis = visibleBedId(state);
  const visitInProp = visit
    ? (visit.beats ? (propBeatInProp(visitBeat, visit.elapsed) ? visit.id : null) : visit.phase === 'through' ? visit.id : null)
    : null;
  const includeInProp = Boolean(state.propVisit || socialInPropId || isPlacePropId(bedVis));
  const inPropId = visitInProp ?? socialInPropId ?? (isPlacePropId(bedVis) ? bedVis : null);
  return {
    x: state.x,
    y: state.y,
    facing: state.facing,
    yawMode,
    clip,
    loop,
    ...(state.mode === 'sit' ? { seated: true } : {}),
    fx,
    socialBeatDone: state.socialBeatDone,
    socialClipToken: state.mode === 'social'
      ? state.socialToken
      : visit
        ? `${visit.id}:${visit.beat}${visit.waitingForLid ? ":lid" : ""}`
        : undefined,
    interactiveRect: hidden ? ZERO_RECT : computeInteractiveRect(state.x, state.y, dims),
    hidden,
    tiltDeg: state.tiltDeg,
    squash: state.squash,
    lookYawDeg: state.lookYawDeg,
    toyReaction,
    bedId: bedVis,
    ...(includeInProp ? { inPropId } : {}),
    ...(state.propCooldownEvent ? { propCooldown: state.propCooldownEvent } : {}),
    ...(state.propFxEvent ? { propFx: state.propFxEvent } : {}),
    ...(state.cameraTriggerEvent ? { cameraTrigger: state.cameraTriggerEvent } : {}),
    mood: {
      affection: state.mood.affection,
      joy: state.mood.joy,
      annoyance: state.mood.annoyance,
      bondLevel: state.mood.bondLevel,
    },
  };
}

/**
 * A yarn-family toy or treat resting on a placed item's top, above her on the floor (I5): walk under it
 * and swat up; the toy gets a small push and falls with normal toy physics. Null when not applicable.
 */
function batToyOffProp(
  state: PetBrainState,
  toy: ToyBrainInput,
  currWa: WorkAreaRect,
  dims: CatDimensions,
): { handled: boolean; earlyReturn: boolean; toyReaction: PetToyReaction | null } | null {
  if (toy.surfaceKind !== 'prop' || !toy.restingOnSurface || toy.dragging || state.perchedWindowId !== null || state.perchedOnOrb) return null;
  const standX = clamp(toy.x, currWa.x + dims.edgeMargin, currWa.x + currWa.w - dims.edgeMargin);
  if (Math.abs(standX - state.x) > 30 * dims.scale) {
    state.mode = 'chase';
    state.walkTargetX = standX;
    state.walkTargetY = currWa.y + currWa.h;
    return { handled: true, earlyReturn: false, toyReaction: null };
  }
  state.facing = toy.x >= state.x ? 1 : -1;
  if (state.toyActionCooldownSec > 0 || state.mode === 'swat') {
    if (state.mode !== 'swat') state.mode = 'watch_cursor';
    return { handled: true, earlyReturn: false, toyReaction: null };
  }
  state.toyActionCooldownSec = 1.15;
  state.mode = 'swat';
  state.nudgeBoat = false;
  state.oneShotRemaining = 0.62;
  return { handled: true, earlyReturn: true, toyReaction: { kind: 'bat_off', facing: state.facing } };
}

/** Zoomies: a run to the far side of her floor (no randomness). */
function startZoomies(state: PetBrainState, areas: readonly WorkAreaRect[], dims: CatDimensions): void {
  if (state.perchedWindowId !== null || state.perchedOnOrb) {
    state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
    state.modeTimer = 0;
    state.stateDuration = 3;
    return;
  }
  const wa = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);
  const margin = effectiveGroundMargin(wa, dims);
  const left = wa.x + margin;
  const right = wa.x + wa.w - margin;
  const target = state.x - left > right - state.x ? left : right;
  state.walkTargetX = clamp(target, left, right);
  state.walkTargetY = wa.y + wa.h;
  state.facing = state.walkTargetX >= state.x ? 1 : -1;
  state.mode = 'ground_walk';
  state.gait = 'run';
  state.modeTimer = 0;
}

/** N1: the fun reaction right after a food (existing clips and fx only). */
function applyFoodEffect(
  state: PetBrainState,
  effect: FoodEffect,
  areas: readonly WorkAreaRect[],
  dims: CatDimensions,
  pushFx: (item: PetFxEvent) => void,
): void {
  const top = state.y - dims.hitH * 0.8;
  state.modeTimer = 0;
  switch (effect) {
    case 'sparkle_hop':
      state.mode = 'celebrate';
      state.oneShotRemaining = CLIP_DURATIONS_SEC.happy_hop;
      pushFx({ kind: 'sparkle', x: state.x, y: top, count: 5 });
      return;
    case 'hearts_hop':
      state.mode = 'celebrate';
      state.oneShotRemaining = CLIP_DURATIONS_SEC.happy_hop;
      pushFx({ kind: 'heart', x: state.x, y: top, count: 3 });
      return;
    case 'contented_sit':
      state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'sit';
      state.stretchPlaying = false;
      state.stateDuration = 7;
      pushFx({ kind: 'purr', x: state.x, y: top, count: 1 });
      return;
    case 'sleepy':
      state.mode = 'lie_down';
      state.oneShotRemaining = CLIP_DURATIONS_SEC.lie_down;
      state.stretchPlaying = false;
      return;
    case 'zoomies':
      startZoomies(state, areas, dims);
      return;
    case 'jiggle':
      // crouch_wiggle first, then the happy hop with a sparkle (the one-shot step runs the wiggle).
      state.mode = 'celebrate';
      state.jiggleSec = FOOD_JIGGLE_WIGGLE_SEC;
      state.oneShotRemaining = CLIP_DURATIONS_SEC.happy_hop;
      return;
    default:
      state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
      state.stateDuration = 3;
  }
}

function handleToyInteraction(
  state: PetBrainState,
  input: PetBrainInput,
  surface: Surface,
  segments: readonly PerchSegment[],
  areas: readonly WorkAreaRect[],
  dims: CatDimensions,
  dt: number,
  pushFx: (item: PetFxEvent) => void,
): { handled: boolean; earlyReturn: boolean; toyReaction: PetToyReaction | null } {
  const toy = input.toy;
  if (!toy || input.focusRunning) {
    if (state.mode === 'eat') {
      state.eatTimer = 0;
      state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
      state.modeTimer = 0;
    }
    state.featherLurkSec = 0;
    return { handled: false, earlyReturn: false, toyReaction: null };
  }

  state.noInteractionSec = 0;
  const currWa = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);

  if (input.others?.length && input.toyOwnerId && input.toyOwnerId !== input.petId) {
    const owner = input.others.find((peer) => peer.id === input.toyOwnerId);
    const index = input.settings.pets.findIndex((pet) => pet.id === input.petId);
    const side = owner ? (owner.x >= toy.x ? -1 : 1) : (index % 2 ? 1 : -1);
    const spacing = dims.hitW + 40;
    const toyActive = toy.interested || toy.kind !== 'yarn';
    if (
      toyActive &&
      state.perchedWindowId !== null &&
      (toy.y > state.y + 40 * dims.scale || (toy.surfaceKind === 'window' && toy.surfaceWindowId !== state.perchedWindowId))
    ) {
      state.ignoreFallWindowId = state.perchedWindowId;
      state.perchedWindowId = null;
      enterFall(state, input, areas, dims);
      state.eatTimer = 0;
      return { handled: true, earlyReturn: true, toyReaction: null };
    }
    const toyWa = monitorAt(toy.x, toy.y, areas) ?? nearestWorkArea(toy.x, toy.y, areas);
    const targetX = clamp(toy.x + side * spacing * Math.max(1, Math.ceil(Math.max(1, index) / 2)), toyWa.x + dims.hitHalfW, toyWa.x + toyWa.w - dims.hitHalfW);
    if (Math.abs(toy.x - state.x) > 8) state.facing = toy.x >= state.x ? 1 : -1;
    state.lookYawDeg = clamp((toy.x - state.x) * 0.08, -18, 18);
    const tooClose = Math.abs(state.x - toy.x) < spacing || (owner && Math.abs(state.x - owner.x) < spacing);
    const tooFar = toyActive && state.perchedWindowId === null && (toyWa !== currWa || Math.abs(state.x - toy.x) > spacing * 1.6);
    if (tooClose || tooFar) {
      state.mode = state.perchedWindowId !== null ? 'perch_walk' : 'ground_walk';
      state.walkTargetX = state.perchedWindowId !== null ? clamp(targetX, surface.x1 + dims.edgeMargin, surface.x2 - dims.edgeMargin) : targetX;
      state.walkTargetY = state.perchedWindowId === null ? toyWa.y + toyWa.h : null;
    } else {
      state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'watch_cursor';
    }
    state.eatTimer = 0;
    return { handled: true, earlyReturn: false, toyReaction: null };
  }

  if (toy.kind === 'treat') {
    state.featherLurkSec = 0;
    if (state.mode === 'eat') {
      state.facing = toy.x >= state.x ? 1 : -1;
      state.eatTimer -= dt;
      if (state.eatTimer <= 0) {
        state.eatTimer = 0;
        const res = state.mood.fed();
        pushFx({
          kind: 'heart',
          x: state.x,
          y: state.y - dims.hitH * 0.85,
          count: res.heartsToSpawn,
        });
        const food = getFoodSpec(toy.itemId);
        if (food && needsEnabled(input.settings)) {
          state.fullness = clamp01(state.fullness + food.fullness);
          state.energy = clamp01(state.energy + (food.energy ?? 0));
        }
        if (res.levelUp) {
          state.mode = 'celebrate';
          state.oneShotRemaining = 0.88;
        } else if (food && food.effect !== 'none') {
          applyFoodEffect(state, food.effect, areas, dims, pushFx);
        } else {
          state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
          state.modeTimer = 0;
          state.stateDuration = rngRange(state, 3, 6);
        }
        return {
          handled: true,
          earlyReturn: true,
          toyReaction: { kind: 'ate_treat', facing: state.facing },
        };
      }
      return {
        handled: true,
        earlyReturn: true,
        toyReaction: { kind: 'eating_treat', facing: state.facing },
      };
    }

    if (Math.abs(toy.x - state.x) > 8) state.facing = toy.x >= state.x ? 1 : -1;
    state.lookYawDeg = clamp((toy.x - state.x) * 0.08, -18, 18);
    if (toy.dragging || !toy.restingOnSurface) {
      state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'watch_cursor';
      return { handled: true, earlyReturn: false, toyReaction: null };
    }

    const toyWa = monitorAt(toy.x, toy.y, areas) ?? nearestWorkArea(toy.x, toy.y, areas);
    const sameMonitorOrWindow = state.perchedWindowId !== null || toyWa === currWa;
    const sameSurface = sameMonitorOrWindow && Math.abs(toy.y - state.y) <= 28 * dims.scale;
    if (sameSurface) {
      const targetX = clamp(toy.x, surface.x1 + dims.edgeMargin, surface.x2 - dims.edgeMargin);
      const dist = Math.abs(targetX - state.x);
      if (dist <= 44 * dims.scale) {
        state.mode = 'eat';
        state.eatTimer = 2.5;
        return {
          handled: true,
          earlyReturn: true,
          toyReaction: { kind: 'eating_treat', facing: state.facing },
        };
      }
      state.mode = state.perchedWindowId !== null ? 'perch_walk' : 'ground_walk';
      state.walkTargetX = targetX;
      state.walkTargetY = state.perchedWindowId === null ? toy.y : null;
      return { handled: true, earlyReturn: false, toyReaction: null };
    }

    if (toy.y > state.y + 28 * dims.scale && state.perchedWindowId !== null) {
      state.ignoreFallWindowId = state.perchedWindowId;
      state.perchedWindowId = null;
      enterFall(state, input, areas, dims);
      return { handled: true, earlyReturn: true, toyReaction: null };
    }

    const batOff = batToyOffProp(state, toy, currWa, dims);
    if (batOff) return batOff;

    if (state.perchedWindowId === null && toy.surfaceKind === 'ground') {
      const resolved = resolveReachableGroundTarget(currWa, toy.x, toy.y, areas, dims);
      if (resolved.reachable || resolved.firstSide !== null || Math.abs(resolved.targetX - state.x) > 4) {
        state.mode = 'ground_walk';
        state.walkTargetX = toy.x;
        state.walkTargetY = toy.y;
      } else {
        state.mode = 'watch_cursor';
      }
      return { handled: true, earlyReturn: false, toyReaction: null };
    }

    if (toy.surfaceKind === 'window' && toy.surfaceWindowId !== null) {
      const seg = segments.find((s) => s.windowId === toy.surfaceWindowId);
      if (seg) {
        const hopX = clamp(toy.x, seg.x1 + dims.edgeMargin, seg.x2 - dims.edgeMargin);
        const segWa = monitorAt(hopX, seg.y, areas) ?? nearestWorkArea(hopX, seg.y, areas);
        const dist = Math.hypot(hopX - state.x, seg.y - state.y);
        const directWindowLeap =
          state.perchedWindowId !== null &&
          state.perchedWindowId !== seg.windowId &&
          segWa === currWa &&
          dist <= 460 * dims.scale;
        if ((segWa === currWa && Math.abs(hopX - state.x) <= 24 * dims.scale) || directWindowLeap) {
          state.perchedWindowId = null;
          state.hopStartX = state.x;
          state.hopStartY = state.y;
          state.hopTargetX = hopX;
          state.hopTargetY = seg.y;
          state.hopElapsed = 0;
          state.hopDuration = clamp(0.45 + dist * 0.0006, 0.45, 0.9);
          state.hopTargetWindowId = seg.windowId;
          state.hopTargetOrb = false;
          state.hopLandOnFinish = false;
          state.facing = hopX >= state.x ? 1 : -1;
          state.mode = 'hop_up';
          state.modeTimer = 0;
          return { handled: true, earlyReturn: true, toyReaction: null };
        }
        if (state.perchedWindowId !== null && state.perchedWindowId !== seg.windowId) {
          state.ignoreFallWindowId = state.perchedWindowId;
          state.perchedWindowId = null;
          enterFall(state, input, areas, dims);
          return { handled: true, earlyReturn: true, toyReaction: null };
        }
        state.mode = 'chase';
        state.walkTargetX = hopX;
        state.walkTargetY = segWa.y + segWa.h;
        return { handled: true, earlyReturn: false, toyReaction: null };
      }
    }
    return { handled: true, earlyReturn: false, toyReaction: null };
  }

  if (state.mode === 'eat') {
    state.eatTimer = 0;
    state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
  }

  if (toy.kind === 'yarn') {
    state.featherLurkSec = 0;
    if (Math.abs(toy.x - state.x) > 8) state.facing = toy.x >= state.x ? 1 : -1;
    state.lookYawDeg = clamp((toy.x - state.x) * 0.08, -18, 18);

    if (toy.dragging || !toy.interested) {
      if (state.mode === 'chase' || state.mode === 'crouch') {
        state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'watch_cursor';
      }
      return { handled: true, earlyReturn: false, toyReaction: null };
    }

    const toyWa = monitorAt(toy.x, toy.y, areas) ?? nearestWorkArea(toy.x, toy.y, areas);
    const sameMonitorOrWindow = state.perchedWindowId !== null || toyWa === currWa;
    const sameSurface = sameMonitorOrWindow && Math.abs(toy.y - state.y) <= 36 * dims.scale;
    if (sameSurface) {
      const targetX = clamp(toy.x, surface.x1 + dims.edgeMargin, surface.x2 - dims.edgeMargin);
      const dist = Math.abs(toy.x - state.x);
      if (dist <= 54 * dims.scale && state.toyActionCooldownSec <= 0) {
        if (toy.play === 'nudge') {
          state.toyActionCooldownSec = 0.85;
          const res = state.mood.played();
          pushFx({
            kind: 'heart',
            x: state.x,
            y: state.y - dims.hitH * 0.85,
            count: res.heartsToSpawn,
          });
          state.mode = 'swat';
          state.nudgeBoat = true;
          state.oneShotRemaining = CLIP_DURATIONS_SEC.boop;
          return {
            handled: true,
            earlyReturn: true,
            toyReaction: { kind: 'nudge_yarn', facing: state.facing },
          };
        }
        const fastRoll = Math.abs(toy.vx) >= 160 * dims.scale;
        state.toyActionCooldownSec = toy.play === 'dribble' ? 0.72 : 1.15;
        const res = state.mood.played();
        pushFx({
          kind: 'heart',
          x: state.x,
          y: state.y - dims.hitH * 0.85,
          count: res.heartsToSpawn,
        });
        if (fastRoll) {
          state.mode = 'pounce';
          state.pounceSource = 'yarn';
          state.pounceStartX = state.x;
          state.pounceStartY = state.y;
          state.pounceTargetX = targetX;
          state.pounceElapsed = 0;
          state.pounceDuration = 0.45;
          return {
            handled: true,
            earlyReturn: true,
            toyReaction: { kind: 'pounce_yarn', facing: state.facing },
          };
        }
        state.mode = 'swat';
        state.nudgeBoat = false;
        state.oneShotRemaining = 0.62;
        return {
          handled: true,
          earlyReturn: true,
          toyReaction: { kind: 'swat_yarn', facing: state.facing },
        };
      }

      const chaseDist = toy.play === 'dribble' ? 42 * dims.scale : toy.play === 'nudge' ? 44 * dims.scale : 48 * dims.scale;
      if (dist > chaseDist) {
        state.mode = 'chase';
        state.walkTargetX = targetX;
        state.walkTargetY = state.perchedWindowId === null ? toy.y : null;
      } else if (state.mode !== 'swat') {
        state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'watch_cursor';
      }
      return { handled: true, earlyReturn: false, toyReaction: null };
    }

    if (toy.y > state.y + 36 * dims.scale && state.perchedWindowId !== null) {
      state.ignoreFallWindowId = state.perchedWindowId;
      state.perchedWindowId = null;
      enterFall(state, input, areas, dims);
      return { handled: true, earlyReturn: true, toyReaction: null };
    }

    const batOff = batToyOffProp(state, toy, currWa, dims);
    if (batOff) return batOff;

    if (state.perchedWindowId === null && toy.surfaceKind === 'ground' && toy.restingOnSurface) {
      const resolved = resolveReachableGroundTarget(currWa, toy.x, toy.y, areas, dims);
      if (resolved.reachable || resolved.firstSide !== null || Math.abs(resolved.targetX - state.x) > 4) {
        state.mode = 'chase';
        state.walkTargetX = toy.x;
        state.walkTargetY = toy.y;
      } else {
        state.mode = 'watch_cursor';
      }
      return { handled: true, earlyReturn: false, toyReaction: null };
    }

    if (toy.surfaceKind === 'window' && toy.surfaceWindowId !== null) {
      const seg = segments.find((s) => s.windowId === toy.surfaceWindowId);
      if (seg) {
        const hopX = clamp(toy.x, seg.x1 + dims.edgeMargin, seg.x2 - dims.edgeMargin);
        const segWa = monitorAt(hopX, seg.y, areas) ?? nearestWorkArea(hopX, seg.y, areas);
        const dist = Math.hypot(hopX - state.x, seg.y - state.y);
        const directWindowLeap =
          state.perchedWindowId !== null &&
          state.perchedWindowId !== seg.windowId &&
          segWa === currWa &&
          dist <= 460 * dims.scale;
        if ((segWa === currWa && Math.abs(hopX - state.x) <= 24 * dims.scale) || directWindowLeap) {
          state.perchedWindowId = null;
          state.hopStartX = state.x;
          state.hopStartY = state.y;
          state.hopTargetX = hopX;
          state.hopTargetY = seg.y;
          state.hopElapsed = 0;
          state.hopDuration = clamp(0.45 + dist * 0.0006, 0.45, 0.9);
          state.hopTargetWindowId = seg.windowId;
          state.hopTargetOrb = false;
          state.hopLandOnFinish = false;
          state.facing = hopX >= state.x ? 1 : -1;
          state.mode = 'hop_up';
          state.modeTimer = 0;
          return { handled: true, earlyReturn: true, toyReaction: null };
        }
        if (state.perchedWindowId !== null && state.perchedWindowId !== seg.windowId) {
          state.ignoreFallWindowId = state.perchedWindowId;
          state.perchedWindowId = null;
          enterFall(state, input, areas, dims);
          return { handled: true, earlyReturn: true, toyReaction: null };
        }
        state.mode = 'chase';
        state.walkTargetX = hopX;
        state.walkTargetY = segWa.y + segWa.h;
      }
    }
    return { handled: true, earlyReturn: false, toyReaction: null };
  }

  // Feather wand hunting: lurk low & slow -> crouch_wiggle -> pounce; fast wave -> watch/chase
  const fx = toy.x;
  const fy = toy.y;
  const heightAbove = surface.y - fy;
  const horizDist = Math.abs(fx - state.x);
  const lowHeight = 120 * dims.scale;
  const abortHeight = 185 * dims.scale;
  const maxTrackDist = 340 * dims.scale;
  const abortDist = 440 * dims.scale;
  const lurkSpeedLimit = 140 * dims.scale;
  const enticeSpeedLimit = 280 * dims.scale;

  if (Math.abs(fx - state.x) > 8) state.facing = fx >= state.x ? 1 : -1;
  state.lookYawDeg = clamp((fx - state.x) * 0.08, -18, 18);

  // A feather that stays put stops being interesting: after two pounces at the
  // same spot she just watches until it moves again.
  const featherMovedSincePounce =
    Math.hypot(fx - state.featherPounceX, fy - state.featherPounceY) > FEATHER_MOVED_PX * dims.scale;
  if (featherMovedSincePounce) state.featherPounceStreak = 0;
  const boredOfFeather = state.featherPounceStreak >= FEATHER_BORED_STREAK;

  if (state.perchedWindowId !== null && fy > state.y + 45 * dims.scale && !boredOfFeather) {
    state.ignoreFallWindowId = state.perchedWindowId;
    state.perchedWindowId = null;
    state.perchCooldownSec = rngRange(state, 16, 28);
    enterFall(state, input, areas, dims);
    return { handled: true, earlyReturn: true, toyReaction: null };
  }

  if (state.mode === 'crouch') {
    if (heightAbove > abortHeight || horizDist > abortDist) {
      state.mode = 'watch_cursor';
      state.featherLurkSec = 0;
      state.modeTimer = 0;
      return { handled: true, earlyReturn: false, toyReaction: null };
    }
    if (state.modeTimer >= 0.55) {
      state.mode = 'pounce';
      state.pounceSource = 'feather';
      state.pounceStartX = state.x;
      state.pounceStartY = state.y;
      state.pounceTargetX = clamp(fx, surface.x1 + dims.edgeMargin, surface.x2 - dims.edgeMargin);
      state.pounceElapsed = 0;
      state.pounceDuration = 0.50;
      state.featherLurkSec = 0;
      state.featherPounceStreak += 1;
      state.featherPounceX = fx;
      state.featherPounceY = fy;
      return { handled: true, earlyReturn: true, toyReaction: null };
    }
    return { handled: true, earlyReturn: false, toyReaction: null };
  }

  if (
    !boredOfFeather &&
    state.toyActionCooldownSec <= 0 &&
    heightAbove >= -10 &&
    heightAbove <= lowHeight &&
    horizDist <= maxTrackDist &&
    toy.featherSpeed <= enticeSpeedLimit
  ) {
    state.featherLurkSec += toy.featherSpeed <= lurkSpeedLimit ? dt : dt * 0.65;
    if (state.featherLurkSec >= 0.55) {
      state.featherLurkSec = 0;
      state.mode = 'crouch';
      state.crouchSource = 'feather';
      state.modeTimer = 0;
      return { handled: true, earlyReturn: false, toyReaction: null };
    }
  } else {
    state.featherLurkSec = Math.max(0, state.featherLurkSec - dt * 0.6);
  }

  if (toy.featherSpeed > enticeSpeedLimit && horizDist > 68 * dims.scale) {
    state.mode = 'chase';
    state.walkTargetX = state.perchedWindowId === null ? fx : clamp(fx, surface.x1 + dims.edgeMargin, surface.x2 - dims.edgeMargin);
    state.walkTargetY = state.perchedWindowId === null ? fy : null;
  } else if (state.mode !== 'chase' || horizDist <= 56 * dims.scale) {
    state.mode = 'watch_cursor';
  }
  return { handled: true, earlyReturn: false, toyReaction: null };
}

/**
 * Pure deterministic step of the Little Vivi desktop pet state machine.
 * Note: mutates a shallow clone of scalar fields or runs cleanly on a fresh state;
 * returns `{ state, output }` so callers can treat `step` functionally.
 */
/** New visits only run with placed items. Empty props never touch the legacy RNG. */
function emitPropFx(state: PetBrainState, id: string, kind: PropFxKind, dir?: -1 | 1, strength?: number): void {
  const seq = (state.propFxSeq ?? 0) + 1;
  state.propFxSeq = seq;
  state.propFxEvent = dir === undefined ? { id, kind, seq } : { id, kind, seq, dir };
  if (strength !== undefined) state.propFxEvent.strength = strength;
}

/** A perch whose top holds items with no pet-sized gap left: she does not hop up there (I5). */
function perchBlocked(prop: PetPropInput, dims: CatDimensions): boolean {
  return prop.behaviour === 'perch' && !!prop.topItems?.length && perchSpot(prop, dims.hitW) === null;
}

function cancelPropVisit(state: PetBrainState, areas?: readonly WorkAreaRect[], dims?: CatDimensions): void {
  state.propVisit = undefined;
  state.perchCooldownSec = Math.max(state.perchCooldownSec, 8);
  if (state.mode === 'prop') {
    if (areas?.length && dims) {
      const wa = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);
      const groundY = wa.y + wa.h;
      if (state.y < groundY - 24 * dims.scale) {
        state.mode = 'fall';
        state.modeTimer = 0;
        state.fallVy = 0;
        state.fallVx = 0;
        state.fallShortHop = true;
        return;
      }
      state.y = groundY;
    }
    state.mode = 'ground_idle';
    state.modeTimer = 0;
    state.stateDuration = 3;
  }
}

/** A failed visit must not leave the pet midair, off-screen or immediately trying that same prop again. */
function recoverPropVisit(state: PetBrainState, input: PetBrainInput, areas: readonly WorkAreaRect[], dims: CatDimensions): void {
  const id = state.propVisit?.id;
  if (!id) return;
  state.propCooldowns = { ...state.propCooldowns,
    [id]: Math.max(state.propCooldowns?.[id] ?? 0, state.time + PROP_FAILED_VISIT_COOLDOWN_SEC) };
  state.dropFromY = undefined;
  const area = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);
  const margin = effectiveGroundMargin(area, dims);
  const floor = area.y + area.h;
  state.x = clamp(state.x, area.x + margin, area.x + area.w - margin);
  state.y = clamp(state.y, area.y, floor);
  const airborne = state.y < floor - 3;
  cancelPropVisit(state, areas, dims);
  if (airborne) enterFall(state, input, areas, dims);
}

/** Clearance or target movement can hold a scripted walk open without approaching its destination. */
function propTravelStalled(v: PropPlaySession, distance: number, dt: number, dims: CatDimensions, crossedScreen: boolean): boolean {
  if (v.travelBest === undefined || crossedScreen || distance + Math.max(3, 7 * dims.scale) <= v.travelBest) {
    v.travelBest = distance;
    v.travelStillSec = 0;
  } else {
    v.travelStillSec = (v.travelStillSec ?? 0) + dt;
  }
  return (v.travelStillSec ?? 0) >= PROP_TRAVEL_STALL_SEC;
}

function syncPropVisitMetadata(v: PropPlaySession, fallbackX: number): void {
  v.travelBest = undefined;
  v.travelStillSec = undefined;
  const b = v.beats[v.beat];
  v.phase = propBeatPhase(b);
  if (!b) return;
  if (b.do === 'go_to') {
    v.clip = b.gait;
    v.yaw = 'profile';
    v.targetX = b.x;
    v.duration = 0;
  } else if (b.do === 'arc') {
    v.clip = b.clip;
    v.yaw = 'profile';
    v.targetX = b.targetX;
    v.duration = b.duration;
  } else if (b.do === 'play') {
    v.clip = b.clip;
    v.yaw = b.yaw ?? 'profile';
    v.targetX = fallbackX;
    v.duration = b.sec ?? CLIP_DURATIONS_SEC[b.clip];
  }
}

function startPropPlay(
  state: PetBrainState,
  prop: PetPropInput,
  input: PetBrainInput,
  dims: CatDimensions,
  areas: readonly WorkAreaRect[],
  forced = false,
  leadHappyHop = false,
): boolean {
  if (isBoxPropId(prop.id) && prop.boxClosed) return false;
  if (perchBlocked(prop, dims)) {
    // Owner asked for an occupied perch: play with what sits on it instead (from the floor).
    const top = input.props?.find((p) => p.on === prop.id);
    if (!top) return false;
    prop = top;
  }
  const nowMs = input.nowMs ?? state.time * 1000;
  const canEatTray = (input.settings.nextPropFeedAtMs?.[prop.id] ?? 0) <= nowMs;
  const allowMushroomNap = !forced && (state.lastMushroomNapSec === undefined || state.time - state.lastMushroomNapSec >= 300);
  const posePeers = (input.others ?? []).filter((p) => p.propId === prop.id);
  const order = input.settings.pets.map((p) => p.id);
  const poseSide: -1 | 1 = posePeers.length
    ? (state.x <= posePeers[0].x ? -1 : 1)
    : (order.indexOf(input.petId ?? order[0]) % 2 ? 1 : -1);
  const tunnelPeer = prop.behaviour === 'tunnel' && posePeers.length ? posePeers[0] : null;
  const { beats, side } = buildPropPlayBeats({
    prop,
    petX: state.x,
    petY: state.y,
    dims,
    areas,
    rng: () => nextRng(state),
    canEatTray,
    allowMushroomNap,
    poseSide,
    leadHappyHop,
    allowDisplacement: forced && !input.settings.quiet && (!needsEnabled(input.settings) || state.energy >= .35),
    ...(tunnelPeer ? { peerX: tunnelPeer.x, slot: posePeers.length } : {}),
  });
  if (!beats.length) return false;
  if (prop.behaviour === 'perch' && beats.some((b) => b.do === 'play' && b.isNap)) {
    state.lastMushroomNapSec = state.time;
  }
  beginPropSession(state, prop, beats, side);
  return true;
}

function beginPropSession(state: PetBrainState, prop: PetPropInput, beats: PropPlaySession['beats'], side: -1 | 1): void {
  state.propCooldowns = { ...state.propCooldowns, [prop.id]: state.time + rngRange(state, 18, 35) };
  const session: PropPlaySession = {
    id: prop.id,
    beats,
    beat: 0,
    elapsed: 0,
    startX: state.x,
    startY: state.y,
    fxFired: false,
    propFxFired: false,
    cameraFired: false,
    lastLoopFxAt: -1,
    side,
    phase: 'approach',
    clip: 'trot',
    yaw: 'profile',
    duration: 0,
    targetX: state.x,
    returned: false,
    lastPropX: prop.x,
    lastPropY: prop.y,
    lastPropFeetY: prop.feetY,
  };
  syncPropVisitMetadata(session, state.x);
  state.propVisit = session;
  state.inBedId = null;
  state.hopTargetBedId = null;
  state.hopFromBedId = null;
  state.perchedWindowId = null;
  state.perchedOnOrb = false;
  state.goal = null;
  state.mode = 'prop';
  state.modeTimer = 0;
  state.stretchPlaying = false;
}

// ---------------------------------------------------------------------------------------------
// Drop a pet onto an item (BRIEF-I5 section 7). Only runs while items are placed; with none, every path below is
// skipped and no RNG is drawn, so a drop behaves exactly as before.
// ---------------------------------------------------------------------------------------------

function dropProps(input: PetBrainInput): readonly PetPropInput[] {
  return input.allProps ?? input.props ?? [];
}

/** Play-lease capacity of an item: the arch fits two pets (as in the I4 leases); the mushroom
 * trampoline and the tunnel take every pet (owner report: a second pet fell through / was refused). */
function propLeaseCapacity(prop: PetPropInput, input?: PetBrainInput): number {
  if (prop.behaviour === 'perch' || prop.behaviour === 'tunnel') return Math.max(1, input?.settings.pets.length ?? 1);
  return prop.behaviour === 'pose' ? 2 : 1;
}

/** Shared drop slots (multi-pet only): the nearest other pet already playing on this item. */
function sharedPropPeer(state: PetBrainState, prop: PetPropInput, input: PetBrainInput): { peer: PetPeerSnapshot; count: number } | null {
  if (prop.behaviour !== 'perch' && prop.behaviour !== 'tunnel') return null;
  const holders = leaseHolders(input, prop.id);
  if (!holders.length) return null;
  const peer = [...holders].sort((a, b) => Math.abs(a.x - state.x) - Math.abs(b.x - state.x))[0];
  return { peer, count: holders.length };
}

function leaseHolders(input: PetBrainInput, propId: string): readonly PetPeerSnapshot[] {
  return (input.others ?? []).filter((p) => p.propId === propId);
}

/** An owner drop takes priority over ambient toys. Focus, Rest and social scripts keep their own rules. */
function canDropPlay(input: PetBrainInput): boolean {
  return dropProps(input).length > 0 && !input.focusRunning && !input.settings.rested && !input.social;
}

/**
 * Item tops a dropped pet can land on now: items with a `petSurface`, not under a stacked item, and not taken by
 * another pet (anyone holding a one-pet item's lease, or a pet up on the arch / the arch's two leases used).
 */
function petDropSurfaces(input: PetBrainInput, padPx = 0, closedBoxesOnly = false): Surface[] {
  const out: Surface[] = [];
  for (const p of dropProps(input)) {
    const closedBox = isBoxPropId(p.id) && p.boxClosed;
    if (closedBoxesOnly && !closedBox) continue;
    if (p.petTopY === undefined || p.petTopHalfW === undefined || (p.on && !closedBox) || (p.behaviour === 'perch' && p.topItems?.length)) continue;
    const holders = leaseHolders(input, p.id);
    // The arch crest fits one pet standing on it; the mushroom cap and tunnel top are shared (with slots).
    if (!closedBox && (holders.length >= propLeaseCapacity(p, input) || p.behaviour === 'pose' && holders.some((h) => h.y < p.y - (p.y - p.petTopY!) / 2))) continue;
    // `padPx` widens only the catch test (her feet's footprint, not her centre); landing clamps to the real top.
    const center = p.petTopX ?? p.x;
    const pad = p.petTopBalance ? Math.min(4, padPx) : padPx;
    out.push({ kind: 'prop', propId: p.id, x1: center - p.petTopHalfW - pad, x2: center + p.petTopHalfW + pad, y: p.petTopY });
  }
  return out;
}

/**
 * A deliberate drop over Usage Bloom should reach its physical top rather than
 * catch the title bar of an app behind the toy. Only bypass virtual window
 * ledges, and only when the existing free-top list has Bloom as the next
 * surface. Real objects, monitor floors, and slot reservations still win.
 */
function ownerDropSurface(
  x: number, y: number, windows: readonly WindowRect[], areas: readonly WorkAreaRect[],
  dims: CatDimensions, orb: PetBrainInput['orb'], surfaces: readonly Surface[],
): Surface {
  const nearest = nearestSurfaceBelow(x, y, windows, areas, dims.perchMinWidth, orb, dims.orbSitOffsetY, surfaces);
  if (nearest.kind !== 'window' || !surfaces.some((s) =>
    s.kind === 'prop' && isUsageBloomPropId(s.propId) && x >= s.x1 && x <= s.x2 && s.y >= y - 2)) return nearest;
  const physical = nearestSurfaceBelow(x, y, [], areas, dims.perchMinWidth, orb, dims.orbSitOffsetY, surfaces);
  return physical.kind === 'prop' && isUsageBloomPropId(physical.propId) ? physical : nearest;
}

/** Picks the nearest x within `[lo, hi]` on a prop's top that is clear of any stacked items, falling back to `wantX`. */
function freePropTopX(prop: PetPropInput, wantX: number, lo: number, hi: number): number {
  const x = clamp(wantX, lo, hi);
  const items = prop.topItems;
  if (!items?.length) return x;
  const blocked = (px: number) => items.some((it) => px > it.x1 + 1e-6 && px < it.x2 - 1e-6);
  if (!blocked(x)) return x;
  const candidates = [lo, hi, ...items.flatMap((it) => [it.x1, it.x2])]
    .map((c) => clamp(c, lo, hi))
    .filter((c) => !blocked(c))
    .sort((a, b) => Math.abs(a - x) - Math.abs(b - x));
  return candidates[0] ?? x;
}

/** Half her feet's footprint: a drop counts as over an item top when it overlaps the top, not only her centre. */
function dropFootPad(dims: CatDimensions): number {
  return dims.hitHalfW * 0.5;
}

/** A release through the visible front of a closed box belongs on the lid, even if the pet's feet are already below it. */
function closedBoxAtDrop(input: PetBrainInput, x: number, grabY: number, feetY: number, dims: CatDimensions): PetPropInput | undefined {
  let closest: PetPropInput | undefined;
  for (const box of dropProps(input)) {
    if (!isBoxPropId(box.id) || !box.boxClosed || box.petTopY === undefined || box.petTopHalfW === undefined) continue;
    if (Math.abs(x - box.x) > box.petTopHalfW + dropFootPad(dims)) continue;
    if (feetY < box.petTopY - 2 || grabY > (box.baseY ?? box.y) + 2) continue;
    if (!closest || Math.abs(x - box.x) < Math.abs(x - closest.x)) closest = box;
  }
  return closest;
}

/**
 * She came down on the floor at `x`: the item she plays with, if any. A top that was taken above her (released over
 * it, higher than it) makes her wait below when its lease still has room (the arch); next, an item whose footprint
 * she is over (released below its top) or a small item within DROP_BESIDE_PX of its edge; a tunnel opening means
 * running through.
 */
function dropFloorTarget(state: PetBrainState, fromY: number, groundY: number, input: PetBrainInput, dims: CatDimensions):
  { prop: PetPropInput; landing: DropLanding } | null {
  const free = new Set(petDropSurfaces(input).map((t) => t.propId));
  let best: { prop: PetPropInput; landing: DropLanding; gap: number } | null = null;
  for (const p of dropProps(input)) {
    if (p.on || (isBoxPropId(p.id) && p.boxClosed) || Math.abs(p.y - groundY) > 3) continue;
    const holders = leaseHolders(input, p.id).length;
    if (holders >= propLeaseCapacity(p, input)) continue;
    const dx = Math.abs(state.x - p.x);
    if (p.petTopY !== undefined && p.petTopHalfW !== undefined && !free.has(p.id) && !(p.behaviour === 'perch' && p.topItems?.length) &&
      Math.abs(state.x - (p.petTopX ?? p.x)) <= p.petTopHalfW && fromY <= p.petTopY + 2) {
      if (holders > 0) return { prop: p, landing: 'wait' };
      continue;
    }
    const small = p.petTopY === undefined;
    const reach = p.halfW + (small ? DROP_BESIDE_PX : p.behaviour === 'tunnel' ? 30 : 0) * dims.scale;
    if (dx > reach) continue;
    const landing: DropLanding = p.behaviour === 'tunnel' && !isBoxPropId(p.id) && dx >= p.halfW * 0.5 ? 'opening' : 'beside';
    const gap = Math.max(0, dx - p.halfW);
    if (!best || gap < best.gap) best = { prop: p, landing, gap };
  }
  return best ? { prop: best.prop, landing: best.landing } : null;
}

/** Starts the play that follows an owner drop; she is standing where she landed. */
function startDropPlay(
  state: PetBrainState,
  prop: PetPropInput,
  landing: DropLanding,
  dropHeight: number,
  input: PetBrainInput,
  dims: CatDimensions,
  areas: readonly WorkAreaRect[],
): boolean {
  const onBoxLid = isBoxPropId(prop.id) && Boolean(prop.boxClosed);
  if (onBoxLid && landing !== 'top') return false;
  if (landing !== 'top' && perchBlocked(prop, dims)) {
    // Over a support with an item on its top: play with that item from the floor (as an owner click does).
    const top = dropProps(input).find((p) => p.on === prop.id);
    if (!top) return false;
    prop = top;
  }
  const wa = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);
  const nowMs = input.nowMs ?? state.time * 1000;
  const order = input.settings.pets.map((p) => p.id);
  const posePeers = (input.others ?? []).filter((p) => p.propId === prop.id);
  const shared = sharedPropPeer(state, prop, input);
  const topHalf = prop.petTopHalfW ?? prop.halfW;
  const slotSide: -1 | 1 = shared ? (state.x > shared.peer.x || state.x === shared.peer.x && order.indexOf(input.petId ?? order[0]) % 2 ? 1 : -1) : 1;
  const { beats, side } = buildDropPlayBeats({
    prop,
    petX: state.x,
    petY: state.y,
    dims,
    areas,
    rng: () => nextRng(state),
    canEatTray: (input.settings.nextPropFeedAtMs?.[prop.id] ?? 0) <= nowMs,
    allowMushroomNap: false,
    poseSide: posePeers.length ? (state.x <= posePeers[0].x ? -1 : 1) : (order.indexOf(input.petId ?? order[0]) % 2 ? 1 : -1),
    landing,
    dropHeight,
    veryHigh: dropHeight > VERY_HIGH_DROP_HIT_H * dims.hitH,
    screenTop: wa.y,
    ...(shared ? { peerX: shared.peer.x, slot: shared.count } : {}),
    ...(shared && prop.behaviour === 'perch' && landing === 'top' ? { slotX: prop.x + slotSide * 0.8 * topHalf } : {}),
  });
  if (!beats.length) return false;
  beginPropSession(state, prop, beats, side);
  if (onBoxLid) state.propVisit!.onBoxLid = true;
  if (landing === 'top' && prop.petTopBalance && state.propVisit) {
    state.propVisit.onBalanceTop = true;
    state.propVisit.lastPropX = prop.petTopX ?? prop.x;
    state.propVisit.lastPropFeetY = prop.petTopY;
  }
  state.squash = -0.22;
  state.noInteractionSec = 0;
  return true;
}

function landOnPropTop(state: PetBrainState, prop: PetPropInput, fromY: number, input: PetBrainInput,
  dims: CatDimensions, areas: readonly WorkAreaRect[]): boolean {
  if (prop.petTopY === undefined || prop.petTopHalfW === undefined) return false;
  state.y = prop.petTopY;
  const half = prop.petTopHalfW;
  const inset = Math.min(dims.edgeMargin, half / 2);
  const center = prop.petTopX ?? prop.x;
  state.x = prop.behaviour === 'pose' || prop.petTopBalance ? center : freePropTopX(prop, state.x, center - half + inset, center + half - inset);
  state.fallVy = 0;
  state.fallVx = 0;
  state.fallShortHop = false;
  state.ignoreFallWindowId = null;
  state.perchedWindowId = null;
  state.perchedOnOrb = false;
  return startDropPlay(state, prop, 'top', Math.max(0, state.y - fromY), input, dims, areas);
}

function beginPropVisit(state: PetBrainState, input: PetBrainInput, dims: CatDimensions, areas: readonly WorkAreaRect[]): boolean {
  const props = input.props;
  const busyWithToy = Boolean(input.toy && (input.toy.kind !== 'yarn' || input.toy.interested || input.toy.dragging));
  if (!props?.length || state.inBedId || state.perchedOnOrb || busyWithToy || input.focusRunning || input.settings.rested || state.goal) return false;
  const available = props.filter((p) => !(isBoxPropId(p.id) && p.boxClosed) && (state.propCooldowns?.[p.id] ?? 0) <= state.time && !perchBlocked(p, dims));
  if (!available.length || nextRng(state) >= 0.55) return false;
  if (state.perchedWindowId !== null) {
    state.ignoreFallWindowId = state.perchedWindowId;
    state.perchedWindowId = null;
    state.perchCooldownSec = rngRange(state, 12, 20);
    enterFall(state, input, areas, dims);
    state.stateDuration = 0.8;
    return true;
  }
  const prop = chooseAmbientProp(available, dims, input.others ?? [], nextRng(state));
  if (!prop) return false;
  state.perchCooldownSec = Math.max(state.perchCooldownSec, 8);
  return startPropPlay(state, prop, input, dims, areas, false);
}

function stepPropVisit(
  state: PetBrainState,
  input: PetBrainInput,
  dims: CatDimensions,
  areas: readonly WorkAreaRect[],
  dt: number,
  pushFx: (fx: PetFxEvent) => void,
  protectedBox?: PetPropInput,
): boolean {
  const visit = state.propVisit;
  if (!visit) return false;
  const prop = protectedBox ?? input.props?.find((p) => p.id === visit.id);
  if (!prop || state.mode !== 'prop' || (!protectedBox && (input.settings.rested || input.focusRunning || input.social || state.goal || input.pointerEvents.length))) {
    if (!prop && state.mode === 'prop') recoverPropVisit(state, input, areas, dims);
    else cancelPropVisit(state, areas, dims);
    return false;
  }
  state.propVisit = { ...visit };
  const v = state.propVisit;
  // Cart crashed into a traffic cone while she was riding inside: startled/ejected out onto the floor!
  if (input.cartCrash && state.cartCrashNonce !== input.cartCrash.nonce && input.cartCrash.cartId === prop.id && isCartPropId(prop.id)) {
    state.cartCrashNonce = input.cartCrash.nonce;
    const crash = input.cartCrash;
    pushFx({ kind: 'puff', x: state.x, y: state.y - dims.hitH * 0.85, count: 3 });
    const wa = monitorAt(prop.x, prop.y, areas) ?? nearestWorkArea(prop.x, prop.y, areas);
    const lo = wa.x + dims.edgeMargin;
    const hi = Math.max(lo, wa.x + wa.w - dims.edgeMargin);
    const dir = crash.dir;
    const ejectDist = crash.hard ? prop.halfW + 95 * dims.scale : prop.halfW + 46 * dims.scale;
    const rawTargetX = prop.x + dir * ejectDist;
    const altTargetX = prop.x - dir * ejectDist;
    const ejectX = rawTargetX >= lo && rawTargetX <= hi ? rawTargetX : Math.min(hi, Math.max(lo, altTargetX));
    const ejectDir: -1 | 1 = ejectX >= state.x ? 1 : -1;
    state.facing = ejectDir;
    v.beats = crash.hard
      ? [
        { do: 'arc', clip: 'social_startle_jump', targetX: prop.x, targetY: prop.feetY - 110 * dims.scale, duration: 0.22, arcHeight: 24 * dims.scale, inPropOnStart: true },
        { do: 'arc', clip: 'social_startle_jump', targetX: ejectX, targetY: prop.y, duration: 0.45, arcHeight: 68 * dims.scale },
        { do: 'play', clip: 'land', sec: 0.35, yaw: 'three_quarter', fx: { kind: 'puff', count: 2 } },
        { do: 'play', clip: 'look_around', sec: 1.5, loop: true, yaw: 'three_quarter' },
      ]
      : [
        { do: 'play', clip: 'social_startle_jump', sec: 0.35, yaw: 'three_quarter', inProp: true, y: prop.feetY },
        { do: 'arc', clip: 'hop_down', targetX: prop.x, targetY: prop.feetY - 96 * dims.scale, duration: 0.22, arcHeight: 16 * dims.scale, inPropOnStart: true },
        { do: 'arc', clip: 'hop_down', targetX: ejectX, targetY: prop.y, duration: 0.42, arcHeight: 40 * dims.scale },
        { do: 'play', clip: 'land', sec: 0.3, yaw: 'profile' },
        { do: 'play', clip: 'look_around', sec: 1.2, loop: true, yaw: 'three_quarter' },
      ];
    v.beat = 0;
    v.elapsed = 0;
    v.startX = state.x;
    v.startY = state.y;
    v.fxFired = false;
    v.propFxFired = false;
    v.cameraFired = false;
    v.lastLoopFxAt = -1;
    syncPropVisitMetadata(v, state.x);
    return true;
  }
  // Carry the pet and shift remaining beat coordinates 1:1 whenever the user drags/moves the prop!
  if (v.onBalanceTop && (!prop.petTopBalance || prop.petTopY === undefined || prop.petTopHalfW === undefined) &&
    propBeatInProp(v.beats?.[v.beat], v.elapsed)) {
    recoverPropVisit(state, input, areas, dims);
    return true;
  }
  if (!prop.boxClosed) v.waitingForLid = false;
  const propX = v.onBalanceTop ? prop.petTopX ?? prop.x : prop.x;
  const propFeetY = v.onBalanceTop ? prop.petTopY ?? prop.feetY : prop.feetY;
  const prevPropX = v.lastPropX ?? propX;
  const prevPropY = v.lastPropY ?? prop.y;
  const prevPropFeetY = v.lastPropFeetY ?? propFeetY;
  const propDx = propX - prevPropX;
  const propDy = prop.y - prevPropY;
  const propFeetDy = propFeetY - prevPropFeetY;
  const propMoved = Math.abs(propDx) > 0.25 || Math.abs(propDy) > 0.25 || Math.abs(propFeetDy) > 0.25;
  if (propMoved) {
    v.lastPropX = propX;
    v.lastPropY = prop.y;
    v.lastPropFeetY = propFeetY;
    v.startX += propDx;
    v.startY += propFeetDy;
    if (v.beats) {
      v.beats = v.beats.map((b, idx) => {
        if (idx < v.beat) return b;
        if (b.do === 'go_to') {
          return { ...b, x: b.x + propDx, ...(b.y !== undefined ? { y: b.y + propFeetDy } : {}) };
        }
        if (b.do === 'arc') {
          return {
            ...b,
            targetX: b.targetX + propDx,
            targetY: b.inPropOnLand ? prop.feetY : b.targetY + propDy,
          };
        }
        if (b.do === 'play' && b.y !== undefined) {
          return { ...b, y: v.onBoxLid ? (prop.boxLidY ?? b.y + propDy) : b.y + propFeetDy };
        }
        return b;
      });
      const curBeat = v.beats[v.beat];
      if (v.onBoxLid || propBeatInProp(curBeat, v.elapsed)) {
        state.x += propDx;
        state.y += propFeetDy;
        if (isCartPropId(prop.id) && Math.abs(propDx) > 1.2) {
          state.facing = propDx >= 0 ? 1 : -1;
        }
      }
    }
  }

  if (protectedBox && (!prop.boxClosed || v.onBoxLid)) {
    const interrupted = state.goal || input.settings.rested || input.focusRunning || input.focusJustCompleted || input.social ||
      (input.playProp && state.playPropNonce !== input.playProp.nonce) ||
      (input.camera && state.cameraNonce !== input.camera.nonce) || (v.onBoxLid && !prop.boxClosed);
    const current = v.beats[v.beat];
    if (interrupted && current?.do === 'play') {
      const exit = v.beats.findIndex((b, i) => i > v.beat && b.do === 'arc' && b.boxExit);
      if (exit > v.beat) {
        v.beat = exit;
        v.elapsed = 0;
        v.startX = state.x;
        v.startY = state.y;
        v.propFxFired = false;
        syncPropVisitMetadata(v, state.x);
      }
    }
  }
  // Backward compatibility for test fixtures that construct a beat-less pose/through propVisit directly.
  if (!v.beats) {
    v.elapsed += dt;
    if (v.phase === 'pose' && v.elapsed >= v.duration) cancelPropVisit(state, areas, dims);
    return true;
  }

  const advance = () => {
    v.beat += 1;
    v.elapsed = 0;
    v.startX = state.x;
    v.startY = state.y;
    v.fxFired = false;
    v.propFxFired = false;
    v.cameraFired = false;
    v.lastLoopFxAt = -1;
    // Consume instantaneous facing turns immediately.
    while (v.beat < v.beats.length && v.beats[v.beat].do === 'face') {
      const fb = v.beats[v.beat];
      if (fb.do === 'face') state.facing = fb.facing;
      v.beat += 1;
    }
    if (v.beat >= v.beats.length) {
      state.y = prop.y;
      cancelPropVisit(state, areas, dims);
      return false;
    }
    syncPropVisitMetadata(v, state.x);
    return true;
  };

  while (v.beat < v.beats.length && v.beats[v.beat].do === 'face') {
    const fb = v.beats[v.beat];
    if (fb.do === 'face') state.facing = fb.facing;
    v.beat += 1;
    if (v.beat >= v.beats.length) {
      state.y = prop.y;
      cancelPropVisit(state, areas, dims);
      return true;
    }
    syncPropVisitMetadata(v, state.x);
  }

  const beat = v.beats[v.beat];
  if (!beat) {
    state.y = prop.y;
    cancelPropVisit(state, areas, dims);
    return true;
  }

  if (isBoxPropId(prop.id) && prop.boxClosed && !v.onBoxLid && !(beat.do === 'arc' && beat.boxExit && !propBeatInProp(beat, v.elapsed))) {
    if (propBeatInProp(beat, v.elapsed)) {
      // Keep the pet trapped inside at the box floor while the lid is shut (box breakout opens the lid after 30s).
      if (beat.do === 'arc') {
        // Finish a dive that has already entered the box, or rewind the start of a blocked exit.
        if (beat.inPropOnLand) {
          state.x = beat.targetX;
          state.y = prop.feetY;
          advance();
        } else {
          state.x = v.startX;
          state.y = prop.feetY;
          v.elapsed = 0;
        }
      } else state.y = prop.feetY;
      v.waitingForLid = true;
      return true;
    }
    recoverPropVisit(state, input, areas, dims);
    return true;
  }

  v.elapsed += dt;
  const maxBeatSec = beat.do === 'go_to' && beat.approach ? 35 : beat.do === 'play' && beat.isNap ? 105 : 22;
  if (v.elapsed > maxBeatSec) {
    if (beat.do === 'go_to') {
      recoverPropVisit(state, input, areas, dims);
      return true;
    }
    advance();
    return true;
  }

  if (beat.do === 'go_to') {
    state.gait = beat.gait;
    v.clip = beat.gait;
    v.yaw = 'profile';
    v.phase = propBeatPhase(beat);
    const speed = gaitSpeed(state, dims);
    if (beat.y !== undefined) state.y = beat.y;
    if (beat.propFx) {
      const interval = beat.propFxInterval ?? 0.34;
      if (!v.propFxFired || v.elapsed - v.lastLoopFxAt >= interval) {
        emitPropFx(state, prop.id, beat.propFx);
        v.propFxFired = true;
        v.lastLoopFxAt = v.elapsed;
      }
    }
    const initialBeat = v.beat;
    const startArea = monitorAt(state.x, state.y, areas);
    if (beat.approach) {
      stepGroundEdgeMove(state, beat.x, prop.y, speed, areas, dims, dt, {
        isFollowTarget: false,
        onArrive: (reachable) => {
          if (!reachable) {
            recoverPropVisit(state, input, areas, dims);
            return;
          }
          advance();
        },
      });
    } else {
      const dx = beat.x - state.x;
      if (Math.abs(dx) > 1.5) {
        state.facing = dx >= 0 ? 1 : -1;
        state.x += Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
      } else {
        state.x = beat.x;
        if (beat.inProp) v.returned = true;
        advance();
      }
    }
    if (state.propVisit === v && v.beat === initialBeat) {
      const blockedEdge = (state.mode as PetModeState) === 'ground_idle';
      const areaChanged = startArea !== monitorAt(state.x, state.y, areas);
      if (blockedEdge || (state.mode === 'prop' &&
        propTravelStalled(v, Math.abs(beat.x - state.x), dt, dims, areaChanged))) {
        // The ground walker can turn around without an arrival callback at an unreachable edge.
        state.mode = 'prop';
        recoverPropVisit(state, input, areas, dims);
        return true;
      }
    }
  } else if (beat.do === 'arc') {
    v.clip = beat.clip;
    v.yaw = 'profile';
    v.phase = 'play';
    if (!v.propFxFired && beat.startFx) {
      emitPropFx(state, prop.id, beat.startFx);
      v.propFxFired = true;
    }
    const t = Math.min(1, v.elapsed / Math.max(0.05, beat.duration));
    if (Math.abs(beat.targetX - v.startX) > 2) {
      state.facing = beat.targetX >= v.startX ? 1 : -1;
    }
    if (beat.boxExit) {
      const liftEnd = 0.26;
      const crossEnd = 0.76;
      const travel = clamp((t - liftEnd) / (crossEnd - liftEnd), 0, 1);
      const clearY = Math.min(v.startY, prop.boxLidY ?? prop.feetY) - 20 * dims.scale;
      state.x = v.startX + (beat.targetX - v.startX) * travel;
      if (t < liftEnd) {
        state.y = clearY + (v.startY - clearY) * (1 - t / liftEnd) ** 2;
      } else if (t > crossEnd) {
        state.y = clearY + (beat.targetY - clearY) * ((t - crossEnd) / (1 - crossEnd)) ** 2;
      } else {
        state.y = clearY - 12 * dims.scale * Math.sin(Math.PI * travel);
      }
    } else {
      state.x = v.startX + (beat.targetX - v.startX) * t;
      const baseY = v.startY + (beat.targetY - v.startY) * t;
      const arcH = beat.arcHeight ?? 36 * dims.scale;
      state.y = baseY - arcH * 4 * t * (1 - t);
    }
    if (t >= 1) {
      state.x = beat.targetX;
      state.y = beat.targetY;
      state.squash = -0.16;
      if (beat.landFx) emitPropFx(state, prop.id, beat.landFx);
      advance();
    }
  } else if (beat.do === 'play') {
    v.clip = beat.clip;
    v.yaw = beat.yaw ?? 'profile';
    v.phase = propBeatPhase(beat);
    const dur = beat.sec ?? CLIP_DURATIONS_SEC[beat.clip];
    v.duration = dur;
    if (beat.y !== undefined) state.y = beat.y;
    let cartSpeed = 0;
    if (isCartPropId(prop.id) && beat.inProp) {
      const cartVx = dt > 0.001 ? propDx / dt : 0;
      cartSpeed = Math.abs(cartVx);
      const prevVx = v.lastCartVx ?? 0;
      const sharpBump = prevVx * cartVx < -35000 || Math.abs(cartVx - prevVx) > 950;
      v.lastCartVx = cartVx;
      // Coasting and desktop samples fluctuate around thresholds. Damping and commit time
      // stop the GPU mixer continually crossfading into the first frame of either clip.
      const smooth = v.cartSpeedSmooth ?? 0;
      v.cartSpeedSmooth = smooth + (cartSpeed - smooth) * Math.min(1, dt / 0.15);
      if (sharpBump || v.cartSpeedSmooth > 780 * dims.scale) {
        v.cartReaction = 'social_startle_jump';
        v.cartReactionUntil = state.time + 0.75;
      } else if (state.time >= (v.cartReactionUntil ?? 0)) {
        const threshold = (v.cartReaction === 'happy_hop' ? 50 : 85) * dims.scale;
        v.cartReaction = v.cartSpeedSmooth > threshold ? 'happy_hop' : undefined;
        v.cartReactionUntil = v.cartReaction ? state.time + 0.65 : undefined;
      }
      const canEmitFx = state.time - (v.cartFxAt ?? -99);
      if (v.cartReaction === 'social_startle_jump') {
        v.clip = v.cartReaction;
        v.yaw = 'three_quarter';
        if (canEmitFx >= 0.45) {
          pushFx({ kind: 'puff', x: state.x, y: state.y - dims.hitH * 0.9, count: 2 });
          v.cartFxAt = state.time;
        }
      } else if (v.cartReaction === 'happy_hop') {
        v.clip = v.cartReaction;
        v.yaw = 'three_quarter';
        const fast = v.cartSpeedSmooth > 320 * dims.scale;
        if (canEmitFx >= (fast ? 0.55 : 0.9)) {
          pushFx({ kind: fast ? 'sparkle' : 'heart', x: state.x, y: state.y - dims.hitH * 0.9, count: fast ? 2 : 1 });
          v.cartFxAt = state.time;
        }
      }
    }
    // While the owner is actively carrying/dragging or coasting the box/cart, stay snugly inside instead of jumping out mid-ride.
    if ((propMoved || cartSpeed > 30) && beat.inProp && v.elapsed >= dur - 0.05) {
      v.elapsed = Math.max(0, dur - 0.05);
    }
    if (beat.fx && !v.fxFired) {
      v.fxFired = true;
      pushFx({
        kind: beat.fx.kind,
        x: beat.fx.atProp ? prop.x : state.x,
        y: (beat.fx.atProp ? prop.y : state.y) - dims.hitH,
        count: beat.fx.count ?? 1,
      });
    }
    if (beat.propFx && !v.propFxFired && v.elapsed >= (beat.propFxAt ?? 0)) {
      v.propFxFired = true;
      emitPropFx(state, prop.id, beat.propFx, beat.knockDir, beat.propFxStrength);
    }
    if (beat.triggerCameraAt !== undefined && !v.cameraFired && v.elapsed >= beat.triggerCameraAt) {
      v.cameraFired = true;
      const cy = prop.y - dims.hitH * 0.25;
      pushFx({ kind: 'flash', x: prop.x, y: cy, count: 1 });
      state.cameraTriggerEvent = { id: prop.id, x: prop.x, y: cy };
    }
    if (v.elapsed >= dur) {
      if (beat.onComplete === 'feed_tray') {
        const fed = state.mood.fed();
        pushFx({ kind: 'heart', x: state.x, y: state.y - dims.hitH * 0.85, count: fed.heartsToSpawn });
        state.propCooldownEvent = { id: prop.id, nextAtMs: (input.nowMs ?? state.time * 1000) + 300000 };
      } else if (beat.onComplete === 'joy') {
        // She had fun (a drop onto the trampoline): joy up, hearts.
        const played = state.mood.played();
        pushFx({ kind: 'heart', x: state.x, y: state.y - dims.hitH * 0.85, count: played.heartsToSpawn });
      }
      advance();
    }
  }
  return true;
}

function stepIndependentPetBrain(
  prevState: PetBrainState,
  input: PetBrainInput,
  dtSeconds: number,
): { state: PetBrainState; output: PetBrainOutput } {
  const dt = Math.min(Math.max(0, dtSeconds), 0.1);
  const state: PetBrainState = { ...prevState, propCooldownEvent: undefined, propFxEvent: undefined, cameraTriggerEvent: undefined, shakeCallEvent: undefined };
  const dims = getCatDimensions(input.catScale ?? input.settings.scale, input.kind ?? input.settings.pets[0].kind);
  const areas = normalizedWorkAreas(input.workAreas);
  // An explicit Rest command chooses a real bed over the focus Orb when one is available.
  const restBed = input.settings.rested && state.bedVisitCooldownSec <= 0 ? pickBed(state, input, areas) : null;
  const restBedPriority = input.settings.rested && (restBed !== null ||
    findBed(input, state.inBedId) !== null || findBed(input, state.hopTargetBedId) !== null);
  const visit = state.propVisit;
  const visitBeat = visit?.beats?.[visit.beat];
  const boxVisit = visit && isBoxPropId(visit.id) && (
    visit.onBoxLid || propBeatInProp(visitBeat, visit.elapsed) || (visitBeat?.do === 'arc' && visitBeat.boxExit)
  ) ? dropProps(input).find((p) => p.id === visit.id) : undefined;
  if (visit && (!input.settings.enabled || input.fullscreen ||
    (!boxVisit && (input.focusRunning || input.settings.rested || input.pointerEvents.length || input.social)))) {
    cancelPropVisit(state, areas, dims);
  } else if (visit && !dropProps(input).some((p) => p.id === visit.id)) {
    recoverPropVisit(state, input, areas, dims);
  }
  state.time += dt;
  // Every trip starts at a walk; the gait only builds up while she keeps travelling.
  if (state.mode !== 'ground_walk' && state.mode !== 'chase' && state.mode !== 'orb_attend' && state.mode !== 'go_to' && state.mode !== 'social' && state.mode !== 'prop') {
    state.gait = 'walk';
  }
  if (state.windowReactCooldownSec > 0) state.windowReactCooldownSec = Math.max(0, state.windowReactCooldownSec - dt);
  if (state.bedVisitCooldownSec > 0) state.bedVisitCooldownSec = Math.max(0, state.bedVisitCooldownSec - dt);

  // 1. Do-not-disturb / disabled / fullscreen gate (rested sleeps visibly instead of hiding)
  if (!input.settings.enabled || input.fullscreen) {
    state.mode = 'hidden';
    state.dropFromY = undefined;
    state.inBedId = null;
    state.hopTargetBedId = null;
    state.hopFromBedId = null;
    state.classifier.reset();
    state.perchedWindowId = null;
    state.ignoreFallWindowId = null;
    state.perchedOnOrb = false;
    state.hopTargetOrb = false;
    state.hopLandOnFinish = false;
    state.fallShortHop = false;
    state.crouchSource = 'cursor';
    state.hasPrevCursor = false;
    state.eatTimer = 0;
    state.featherLurkSec = 0;
    state.wasRested = input.settings.rested;
    return { state, output: buildOutput(state, EMPTY_FX, dims) };
  }

  // Waking back from hidden
  if (state.mode === 'hidden') {
    const wa = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);
    const margin = effectiveGroundMargin(wa, dims);
    state.x = clamp(state.x, wa.x + margin, wa.x + wa.w - margin);
    state.y = wa.y + wa.h;
    state.mode = input.settings.rested && !restBed ? 'lie_down' : 'ground_idle';
    state.modeTimer = 0;
    state.stateDuration = input.settings.rested ? CLIP_DURATIONS_SEC.lie_down : rngRange(state, 3, 7);
  }

  let fxList: PetFxEvent[] | null = null;
  let toyReaction: PetToyReaction | null = null;
  const pushFx = (item: PetFxEvent) => {
    if (!fxList) fxList = [];
    fxList.push(item);
  };

  // Update timers & mood
  state.modeTimer += dt;
  if (state.jiggleSec > 0 && state.mode !== 'celebrate') state.jiggleSec = 0; // an interrupted jiggle never resumes
  state.noInteractionSec += dt;
  if (state.perchCooldownSec > 0) state.perchCooldownSec = Math.max(0, state.perchCooldownSec - dt);
  if (state.playCooldownSec > 0) state.playCooldownSec = Math.max(0, state.playCooldownSec - dt);
  if (state.toyActionCooldownSec > 0) state.toyActionCooldownSec = Math.max(0, state.toyActionCooldownSec - dt);
  if (state.rideGraceSec > 0) state.rideGraceSec = Math.max(0, state.rideGraceSec - dt);
  if (state.idleVarietyCooldownSec > 0) state.idleVarietyCooldownSec = Math.max(0, state.idleVarietyCooldownSec - dt);
  if (state.peekCooldownSec > 0) state.peekCooldownSec = Math.max(0, state.peekCooldownSec - dt);
  state.mood.tick(dt);
  // N1 needs: dt only, no RNG; frozen (and every rule below skipped) while Needs is off.
  const needsOn = needsEnabled(input.settings);
  if (needsOn) {
    const next = stepNeeds(state, activityForMode(state.mode, state.gait), dt);
    state.energy = next.energy;
    state.fullness = next.fullness;
    if (SLEEPY_MODES.has(state.mode)) {
      state.awakeSec = 0;
      state.sleepyStretched = false;
    } else {
      state.awakeSec += dt;
    }
    if (state.hungryCueSec > 0) state.hungryCueSec = Math.max(0, state.hungryCueSec - dt);
    if (input.foodLeft) state.foodDeclined = true;
    else if (input.toy?.kind !== 'treat') state.foodDeclined = false;
  }

  // Springs (squash & tilt)
  [state.squash, state.squashVel] = stepSpring(state.squash, state.squashVel, 0, 240, 28, dt);
  if (state.mode !== 'held') {
    [state.tiltDeg, state.tiltVel] = stepSpring(state.tiltDeg, state.tiltVel, 0, 160, 18, dt);
  }

  // 2. Cursor velocity & stillness tracking
  let cursorApproachedOrMoved = false;
  if (input.cursor) {
    if (state.hasPrevCursor && dt > 1e-4) {
      const dx = input.cursor.x - state.prevCursorX;
      const dy = input.cursor.y - state.prevCursorY;
      const dist = Math.hypot(dx, dy);
      state.cursorSpeed = dist / dt;
      if (dist < 6) {
        state.cursorStillSec += dt;
      } else {
        state.cursorStillSec = 0;
        cursorApproachedOrMoved = true;
      }
    } else {
      state.cursorSpeed = 0;
      if (!state.hasPrevCursor) cursorApproachedOrMoved = true;
    }
    state.prevCursorX = input.cursor.x;
    state.prevCursorY = input.cursor.y;
    state.hasPrevCursor = true;
  } else {
    state.hasPrevCursor = false;
    state.cursorSpeed = 0;
    state.cursorStillSec = 0;
  }

  const segments = input.settings.perchOnWindows
    ? visiblePerchSegments(input.windows, input.workAreas, dims.perchMinWidth)
    : [];

  // 2.5 "Come here": a quick left-right mouse shake away from her calls her to the cursor,
  // on any screen. (A fast swipe right next to her is still play â€” see the pounce rule.)
  if (detectMouseShake(state, input, dt) && input.cursor && !input.focusRunning && state.mode !== 'held') {
    const distToCursor = Math.hypot(input.cursor.x - state.x, input.cursor.y - (state.y - dims.hitH * 0.5));
    if (distToCursor > 220 * dims.scale) {
      state.goal = { kind: 'call', x: input.cursor.x + peerTargetOffset(input, dims), y: input.cursor.y, windowId: null, elapsed: 0, source: 'shake' };
      state.shakeCallEvent = 'start';
      state.noInteractionSec = 0;
    }
  }

  // 2.6 You clicked into another window: she goes to see it (hops on top if it has a free
  // top edge, else sits under it and looks around). Rate-limited so normal work stays calm.
  noticeFocusedWindowChange(state, input, segments, areas);

  // 3. Process pointer events (petting, boop, carry)
  const rect = computeInteractiveRect(state.x, state.y, dims);
  let pointerHandledHold = false;
  for (let i = 0; i < input.pointerEvents.length; i++) {
    const evt = input.pointerEvents[i];
    const zone = zoneAtPoint(evt.x, evt.y, rect, state.facing);
    const overPet = zone !== 'none';
    const events = state.classifier.feed(evt.time, evt.x, evt.y, evt.phase, zone, overPet);
    for (let j = 0; j < events.length; j++) {
      const ge = events[j];
      state.noInteractionSec = 0;

      if (ge.kind === 'tap') {
        if ((state.mode === 'lie_down' || state.mode === 'sleep' || state.mode === 'nap') && !input.settings.rested) {
          state.mode = 'wake_up';
          state.modeTimer = 0;
          state.oneShotRemaining = CLIP_DURATIONS_SEC.wake_up;
          continue;
        }
        const res = state.mood.tap(ge.zone, state.time, () => nextRng(state));
        if (res.swatted) {
          state.mode = 'swat';
          state.oneShotRemaining = CLIP_DURATIONS_SEC.swat;
          pushFx({ kind: 'puff', x: state.x, y: state.y - dims.hitH * 0.85, count: 1 });
        } else if (res.levelUp) {
          state.mode = 'celebrate';
          state.oneShotRemaining = CLIP_DURATIONS_SEC.happy_hop;
          pushFx({ kind: 'sparkle', x: state.x, y: state.y - dims.hitH * 0.75, count: 4 });
        } else {
          state.mode = 'petted';
          state.petZone = ge.zone;
          state.petClip = 'boop';
          state.oneShotRemaining = CLIP_DURATIONS_SEC.boop;
          state.squash = -0.14;
          if (res.heartsToSpawn > 0) {
            pushFx({ kind: 'heart', x: state.x, y: state.y - dims.hitH * 0.85, count: res.heartsToSpawn });
          }
        }
      } else if (ge.kind === 'strokeBegin' || ge.kind === 'stroke') {
        const strokeDt = ge.kind === 'strokeBegin' ? 0.016 : Math.max(dt, 0.016);
        const res = state.mood.stroke(ge.zone, strokeDt, ge.speedPxPerSec);
        if (res.swatted) {
          state.mode = 'swat';
          state.oneShotRemaining = CLIP_DURATIONS_SEC.swat;
          pushFx({ kind: 'puff', x: state.x, y: state.y - dims.hitH * 0.85, count: 1 });
        } else if (res.levelUp) {
          state.mode = 'celebrate';
          state.oneShotRemaining = CLIP_DURATIONS_SEC.happy_hop;
          pushFx({ kind: 'sparkle', x: state.x, y: state.y - dims.hitH * 0.75, count: 5 });
        } else if (res.reaction === 'pet_head' || res.reaction === 'pet_chin' || res.reaction === 'pet_back') {
          state.mode = 'petted';
          state.petZone = ge.zone;
          state.petClip = res.reaction;
          state.oneShotRemaining = 0;
          if (res.heartsToSpawn > 0) {
            pushFx({ kind: 'heart', x: state.x, y: state.y - dims.hitH * 0.88, count: res.heartsToSpawn });
          }
          if (res.purrPulse) {
            pushFx({ kind: 'purr', x: state.x, y: state.y - dims.hitH * 0.55, count: 1 });
          }
        }
      } else if (ge.kind === 'strokeEnd') {
        state.mood.resetZoneTimers();
        if (state.mode === 'petted' && state.petClip !== 'boop') {
          state.mode = state.perchedOnOrb
            ? (input.focusRunning ? 'orb_nap' : 'perch_sit')
            : state.perchedWindowId !== null
              ? 'perch_sit'
              : 'ground_idle';
          state.modeTimer = 0;
          if (state.mode === 'orb_nap') {
            state.modeTimer = CLIP_DURATIONS_SEC.lie_down;
          }
        }
      } else if (ge.kind === 'holdBegin') {
        state.propVisit = undefined;
        state.mode = 'held';
        state.goal = null;
        state.dropFromY = undefined;
        state.inBedId = null;
        state.ownerBed = false;
        state.hopTargetBedId = null;
        state.hopFromBedId = null;
        state.perchedWindowId = null;
        state.perchedOnOrb = false;
        state.hopTargetOrb = false;
        state.hopLandOnFinish = false;
        state.fallShortHop = false;
        state.crouchSource = 'cursor';
        state.fallVx = 0;
        state.x = ge.x;
        state.y = ge.y + dims.hitH * 0.45;
        pointerHandledHold = true;
      } else if (ge.kind === 'holdMove') {
        state.mode = 'held';
        state.x = ge.x;
        state.y = ge.y + dims.hitH * 0.45;
        const targetTilt = clamp(-ge.vx * 0.028, -26, 26);
        [state.tiltDeg, state.tiltVel] = stepSpring(state.tiltDeg, state.tiltVel, targetTilt, 110, 14, Math.max(dt, 0.016));
        pointerHandledHold = true;
      } else if (ge.kind === 'holdEnd') {
        state.x = ge.x;
        state.y = ge.y + dims.hitH * 0.45;
        const dropWa = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);
        const dropMargin = effectiveGroundMargin(dropWa, dims);
        if (!areas.some((wa) => state.x >= wa.x && state.x <= wa.x + wa.w)) {
          state.x = clamp(state.x, dropWa.x + dropMargin, dropWa.x + dropWa.w - dropMargin);
        }
        const box = closedBoxAtDrop(input, state.x, ge.y, state.y, dims);
        if (box && landOnPropTop(state, box, state.y, input, dims, areas)) {
          return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
        }
        // Placed items (BRIEF-I5 s7): their free tops count like window tops, and landing next to one starts play.
        const dropPlay = canDropPlay(input);
        const dropSurfaces = petDropSurfaces(input, dropFootPad(dims), !dropPlay);
        const underTop = dropSurfaces.find((s) => state.x >= s.x1 && state.x <= s.x2 &&
          state.y > s.y && state.y <= s.y + 42 * dims.scale);
        if (underTop) state.y = underTop.y - 2;
        const below = ownerDropSurface(
          state.x, state.y, input.windows, areas, dims, input.focusRunning ? input.orb : null, dropSurfaces,
        );
        // Released right at an item's top or right beside an item: go through the fall step so the play starts there.
        const toItem = below.kind === 'prop' || (dropPlay &&
          below.kind === 'ground' && dropFloorTarget(state, state.y, below.y, input, dims) !== null);
        // Dropped over a bed that stands on the floor below her: she drops into it (unless focus is running or it is full).
        const bedReach = (b: PetBedInput) => Math.max(b.innerHalfW, b.halfW * 0.85);
        const bedUnder =
          below.kind === 'ground'
            ? (input.allBeds ?? input.beds)?.find((b) => Math.abs(b.x - state.x) <= bedReach(b) && Math.abs(b.y - below.y) <= 3 && state.y <= b.y + 4) ?? null
            : null;
        const bedFree = bedUnder !== null && !input.others?.some((p) => p.bedId === bedUnder.id);
        const dropBed = bedFree ? bedUnder : null;
        if (bedUnder && !bedFree) {
          // Bed is already full: place her beside it rather than inside the occupied bed.
          const side: -1 | 1 = state.x >= bedUnder.x ? 1 : -1;
          const offset = bedUnder.halfW + dims.hitHalfW * 0.25;
          const minX = dropWa.x + dropMargin;
          const maxX = dropWa.x + dropWa.w - dropMargin;
          const preferred = bedUnder.x + side * offset;
          const chosen = preferred >= minX && preferred <= maxX ? preferred : bedUnder.x - side * offset;
          state.x = clamp(chosen, minX, maxX);
        }
        if (dropBed) {
          startBedHop(state, dropBed, input.settings.rested || input.focusRunning ? 'nap' : 'sit');
          state.ownerBed = true;
          state.hopDuration = 0.4;
          state.noInteractionSec = 0;
        } else if (state.y < below.y - 4 || toItem) {
          const dropHeight = below.y - state.y;
          state.mode = 'fall';
          state.modeTimer = 0;
          state.fallVy = Math.max(0, ge.vy * 0.25);
          state.fallVx = 0;
          state.fallShortHop = dropHeight <= dims.maxJumpHeight;
          if (dropPlay || below.kind === 'prop') state.dropFromY = state.y;
        } else {
          state.y = below.y;
          state.x = clamp(state.x, below.x1 + dims.edgeMargin, below.x2 - dims.edgeMargin);
          if (below.kind === 'orb' && input.orb) {
            state.perchedOnOrb = true;
            state.perchedOrbX = input.orb.x;
            state.perchedOrbY = input.orb.y;
            state.perchedWindowId = null;
          } else if (below.kind === 'window' && below.windowId !== undefined) {
            const win = input.windows.find((w) => w.id === below.windowId);
            if (win) {
              state.perchedWindowId = win.id;
              state.perchedWinX = win.x;
              state.perchedWinY = win.y;
            }
          }
          state.squash = -0.22;
          state.mode = 'land';
          state.modeTimer = 0;
          state.oneShotRemaining = 0.55;
        }
        pointerHandledHold = true;
      }
    }
  }

  // Stillness hold check when pointer is held without move events
  if (!pointerHandledHold && state.classifier.isActive && !state.classifier.isHolding) {
    const tickEvents = state.classifier.tick(state.time);
    for (let j = 0; j < tickEvents.length; j++) {
      if (tickEvents[j].kind === 'holdBegin') {
        state.propVisit = undefined;
        state.mode = 'held';
        state.goal = null;
        state.dropFromY = undefined;
        state.inBedId = null;
        state.ownerBed = false;
        state.hopTargetBedId = null;
        state.hopFromBedId = null;
        state.perchedWindowId = null;
        state.perchedOnOrb = false;
        state.hopTargetOrb = false;
        state.hopLandOnFinish = false;
        state.fallShortHop = false;
        state.crouchSource = 'cursor';
        state.fallVx = 0;
        state.noInteractionSec = 0;
      }
    }
  }

  if (state.mode === 'held') {
    state.wasRested = input.settings.rested;
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  // Keep control of movement until the pet clears the wall, even when a call or another item interrupts play.
  if (boxVisit && state.propVisit) {
    state.mode = 'prop';
    if (stepPropVisit(state, input, dims, areas, dt, pushFx, boxVisit)) {
      return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
    }
  }

  // 4. Ride / validate currently perched orb or window (1:1 zero lag), or clamp ground into work-area union
  if (
    state.perchedOnOrb &&
    state.mode !== 'hop_up' &&
    state.mode !== 'fall'
  ) {
    if (!input.orb || input.orb.open) {
      descendFromOrb(state, input, dims);
    } else {
      const dx = input.orb.x - state.perchedOrbX;
      const dy = input.orb.y - state.perchedOrbY;
      if (dx !== 0 || dy !== 0) {
        state.x += dx;
        state.y += dy;
        state.perchedOrbX = input.orb.x;
        state.perchedOrbY = input.orb.y;
        if (
          state.mode === 'perch_sit' ||
          state.mode === 'orb_nap' ||
          state.mode === 'peek_down' ||
          state.mode === 'lie_down' ||
          state.mode === 'sleep' ||
          state.mode === 'watch_cursor' ||
          state.mode === 'ride'
        ) {
          state.mode = 'ride';
          state.rideGraceSec = 0.25;
        }
      }
      const topY = orbTopY(input.orb, dims);
      if (
        state.x < input.orb.x - 12 ||
        state.x > input.orb.x + input.orb.w + 12 ||
        Math.abs(state.y - topY) > 12
      ) {
        descendFromOrb(state, input, dims);
      } else {
        state.x = clamp(state.x, input.orb.x + 12, input.orb.x + input.orb.w - 12);
        state.y = topY;
      }
    }
  } else if (
    state.perchedWindowId !== null &&
    state.mode !== 'hop_up' &&
    state.mode !== 'fall'
  ) {
    const win = input.windows.find((w) => w.id === state.perchedWindowId);
    if (!win || !input.settings.perchOnWindows) {
      state.perchedWindowId = null;
      enterFall(state, input, areas, dims);
    } else {
      const dx = win.x - state.perchedWinX;
      const dy = win.y - state.perchedWinY;
      if (dx !== 0 || dy !== 0) {
        state.x += dx;
        state.y += dy;
        state.perchedWinX = win.x;
        state.perchedWinY = win.y;
        if (
          state.mode === 'perch_sit' ||
          state.mode === 'perch_walk' ||
          state.mode === 'peek_down' ||
          state.mode === 'sit_down' ||
          state.mode === 'groom' ||
          state.mode === 'scratch_ear' ||
          state.mode === 'look_around' ||
          state.mode === 'stand_up' ||
          state.mode === 'lie_down' ||
          state.mode === 'sleep' ||
          state.mode === 'watch_cursor' ||
          state.mode === 'ride'
        ) {
          state.mode = 'ride';
          state.rideGraceSec = 0.25;
        }
      }
      const seg = segments.find(
        (s) => s.windowId === state.perchedWindowId && state.x >= s.x1 - 12 && state.x <= s.x2 + 12,
      );
      if (!seg) {
        state.perchedWindowId = null;
        enterFall(state, input, areas, dims);
      } else {
        state.x = clamp(state.x, seg.x1 + dims.edgeMargin, seg.x2 - dims.edgeMargin);
        state.y = seg.y;
        if (state.mode === 'peek_down') {
          const surf: Surface = { kind: 'window', y: seg.y, x1: seg.x1, x2: seg.x2, windowId: seg.windowId };
          if (!isNearPerchEnd(state.x, surf, dims).near) {
            state.mode = 'perch_sit';
            state.modeTimer = 0;
            state.stateDuration = rngRange(state, 3, 6);
          }
        }
      }
    }
  } else if (state.inBedId !== null && state.mode !== 'hop_up' && state.mode !== 'fall') {
    const bed = findBed(input, state.inBedId);
    if (!bed) {
      // The bed was put away under her: drop to the floor.
      state.inBedId = null;
      state.bedPurpose = 'awake';
      enterFall(state, input, areas, dims);
    } else {
      // Ride the bed 1:1 if it is dragged, and stay in its middle.
      state.x += bed.x - state.bedLastX;
      state.bedLastX = bed.x;
      state.bedLastFeetY = bed.feetY;
      const reach = Math.max(4, bed.innerHalfW * 0.35);
      state.x = clamp(state.x, bed.x - reach, bed.x + reach);
      state.y = bed.feetY;
      if (state.mode === 'peek_down') state.mode = 'ground_idle';
    }
  } else if (state.mode === 'prop' && state.propVisit && input.props?.some((p) => p.id === state.propVisit?.id)) {
    // Active prop play owns vertical placement (mushroom cap, jump arcs, tunnel floor).
  } else if (state.mode === 'social' && (state.socialPropId || (state.socialAction && (
    ('y' in state.socialAction && state.socialAction.y !== undefined) ||
    ('arcY' in state.socialAction && state.socialAction.arcY !== undefined) ||
    ('inPropId' in state.socialAction && state.socialAction.inPropId !== undefined)
  )))) {
    // Active social item game owns vertical placement (mushroom king, tunnel ambush).
  } else if (
    state.mode !== 'hop_up' &&
    state.mode !== 'fall' &&
    state.mode !== 'pounce'
  ) {
    if (state.mode === 'peek_down') {
      state.mode = 'ground_idle';
      state.modeTimer = 0;
      state.stateDuration = rngRange(state, 3, 6);
    }
    if (relocateGroundIntoWorkAreas(state, areas, dims)) {
      state.wasRested = input.settings.rested;
      return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
    }
  }

  // Visits yield to gestures, calls, physics and social scripts.
  if (state.propVisit && (state.mode !== 'prop' || state.goal || input.social)) cancelPropVisit(state, areas, dims);
  if (isPlacePropId(state.inBedId) && (input.settings.rested || (input.focusRunning && !state.ownerBed) || input.social || state.goal)) {
    const perch = findBed(input, state.inBedId);
    if (perch) { leaveBed(state, perch, areas, dims); return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) }; }
  }
  const selfPetId = input.petId ?? input.settings.pets[0].id;
  const playProp = input.playProp;
  const wantsPlayProp = Boolean(
    playProp &&
    state.playPropNonce !== playProp.nonce &&
    (!playProp.petId || playProp.petId === selfPetId) &&
    !input.focusRunning && !input.settings.rested && !input.social &&
    !['held', 'fall', 'hidden'].includes(state.mode) && (playProp.ownerOrder || state.mode !== 'petted'),
  );
  let cameraReactedNear = false;
  const camera = input.camera;
  if (camera && state.cameraNonce !== camera.nonce) {
    state.cameraNonce = camera.nonce;
    const isSelfTrigger = Boolean(camera.sourcePetId && camera.sourcePetId === selfPetId);
    if (!camera.sourcePetId && (input.petId === undefined || input.petId === input.settings.pets[0].id)) {
      pushFx({ kind: 'flash', x: camera.x, y: camera.y, count: 1 });
    }
    if (!isSelfTrigger && Math.hypot(state.x - camera.x, state.y - camera.y) <= 400 * dims.scale &&
      !input.focusRunning && !input.settings.rested && !input.social && !state.goal && !['held', 'petted', 'fall', 'hop_up'].includes(state.mode)) {
      state.facing = camera.x >= state.x ? 1 : -1;
      const curBeat = state.propVisit?.beats?.[state.propVisit.beat];
      const isArchPose = (state.propVisit?.phase === 'pose' || (curBeat?.do === 'play' && curBeat.isPose)) &&
        input.props?.find((p) => p.id === state.propVisit?.id)?.behaviour === 'pose';
      if (isArchPose) {
        pushFx({ kind: 'sparkle', x: state.x, y: state.y - dims.hitH, count: 1 });
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
      cameraReactedNear = true;
      if (!wantsPlayProp) {
        cancelPropVisit(state, areas, dims);
        state.mode = 'celebrate';
        state.modeTimer = 0;
        state.oneShotRemaining = CLIP_DURATIONS_SEC.happy_hop;
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
    }
  }
  const lookAt = input.lookAt;
  if (lookAt && state.lookAtNonce !== lookAt.nonce) {
    state.lookAtNonce = lookAt.nonce;
    if (lookAt.sourcePetId !== selfPetId && Math.hypot(state.x - lookAt.x, state.y - lookAt.y) <= 400 * dims.scale &&
      !['held', 'petted', 'fall', 'hop_up', 'pounce', 'hidden', 'social', 'sleep', 'nap', 'orb_nap'].includes(state.mode) && !state.inBedId) {
      state.facing = lookAt.x >= state.x ? 1 : -1;
    }
  }
  // Multi-pet only: turn to watch a partner hop, pounce or zoom about (facing only).
  if (input.watchPeerX != null && !input.social && !state.goal && state.inBedId === null &&
    (state.mode === 'ground_idle' || state.mode === 'sit' || state.mode === 'perch_sit' || state.mode === 'look_around')) {
    state.facing = input.watchPeerX >= state.x ? 1 : -1;
  }
  if (playProp && state.playPropNonce !== playProp.nonce) {
    state.playPropNonce = playProp.nonce;
    if (wantsPlayProp && playProp.ownerOrder === 'bed') {
      const bed = input.beds?.find((p) => p.id === playProp.id);
      if (bed && bed.id !== state.inBedId && !input.others?.some((pet) => pet.bedId === bed.id)) {
        cancelPropVisit(state, areas, dims);
        state.goal = { kind: 'bed', x: bed.x, y: bed.y, windowId: null, elapsed: 0, bedId: bed.id, purpose: 'sit' };
        if (!state.inBedId) {
          state.mode = state.perchedWindowId === null ? 'ground_idle' : 'perch_sit';
          state.oneShotRemaining = 0;
        }
        state.modeTimer = 0;
        state.ownerOrderAcceptedNonce = playProp.nonce;
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
    } else if (wantsPlayProp) {
      const targetProp = input.props?.find((p) => p.id === playProp.id);
      if (targetProp && (!playProp.ownerOrder || (!perchBlocked(targetProp, dims) && !(isBoxPropId(targetProp.id) && targetProp.boxClosed)))) {
        cancelPropVisit(state, areas, dims);
        const started = startPropPlay(state, targetProp, input, dims, areas, true, cameraReactedNear);
        if (started && playProp.ownerOrder === 'prop') state.ownerOrderAcceptedNonce = playProp.nonce;
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
    }
  }

  // 5. Focus completion celebration overrides normal idle (plays on the orb if perched there)
  if (input.focusJustCompleted && state.mode !== 'celebrate' && state.mode !== 'fall') {
    state.mode = 'celebrate';
    state.oneShotRemaining = 0.88;
    state.modeTimer = 0;
    state.squash = 0.16;
    pushFx({ kind: 'sparkle', x: state.x, y: state.y - dims.hitH * 0.8, count: 5 });
    state.wasRested = input.settings.rested;
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  // The director owns the script. This executor has no knowledge of partners.
  // Run after input/gesture/surface/focus priority handling, before autonomous choices.
  if (input.social || prevState.mode === 'social') {
    const directive = input.social;
    const interrupted = state.mode !== prevState.mode && state.mode !== 'social' ||
      state.mode === 'petted' || state.mode === 'fall' ||
      !!state.goal || input.settings.petsPlayTogether === false ||
      (input.settings.rested && (!directive?.allowRested || prevState.mode === 'social' && !state.wasRested));
    const capped = prevState.mode === 'social' && state.modeTimer >= (MODE_SAFETY_CAPS_SEC.social ?? 165);
    if (!directive || interrupted || capped) {
      state.socialToken = undefined;
      state.socialBeatDone = undefined;
      state.socialAction = undefined;
      state.socialPropId = undefined;
      state.socialBeatFxFired = undefined;
      state.socialBeatSwatFired = undefined;
      state.socialBeatCamFired = undefined;
      state.socialLastLoopFxAt = undefined;
      if (state.mode === 'social') {
        // S1: an interaction on a shared window top ends seated on that window.
        state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle'; state.modeTimer = 0; state.stateDuration = 3;
        state.wasRested = input.settings.rested;
        // Preserve her exact location when the partner cancels or the script finishes.
        if (!interrupted || !input.settings.rested && !state.goal) return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
    } else {
      if (state.mode !== 'social') { state.mode = 'social'; state.modeTimer = 0; }
      if (state.socialToken !== directive.token) {
        state.socialToken = directive.token; state.socialBeatDone = undefined;
        state.socialActionSec = 0; state.socialStartX = state.x; state.socialStartY = state.y; state.gait = 'walk';
        state.socialBeatFxFired = false; state.socialBeatSwatFired = false; state.socialBeatCamFired = false;
        state.socialLastLoopFxAt = -1;
      }
      state.socialPropId = directive.propId;
      state.socialAction = directive.action;
      state.socialActionSec = (state.socialActionSec ?? 0) + dt;
      state.wasRested = input.settings.rested;
      state.lookYawDeg = 0;
      const action = directive.action;
      let done = false;
      if (action.do === 'wait') {
        if (action.y !== undefined) state.y = action.y;
        done = true;
      } else if (action.do === 'face') {
        state.facing = action.facing; done = true;
      } else if (action.do === 'go_to') {
        const surface = currentSurfaceBounds(state, segments, areas, input.orb, dims);
        const target = clamp(action.x, surface.x1 + dims.edgeMargin, surface.x2 - dims.edgeMargin);
        const dx = target - state.x;
        if (action.gait) state.gait = action.gait;
        else updateGait(state, dx, dims);
        if (Math.abs(dx) > 0.01) state.facing = dx < 0 ? -1 : 1;
        const step = Math.min(Math.abs(dx), gaitSpeed(state, dims) * dt);
        state.x += Math.sign(dx) * step;
        if (action.y !== undefined) state.y = action.y;
        if (action.propFx) {
          const sec = state.socialActionSec ?? 0;
          if (!state.socialBeatFxFired || (action.inPropId && sec - (state.socialLastLoopFxAt ?? -1) >= 0.34)) {
            emitPropFx(state, action.propFx.id, action.propFx.kind);
            state.socialBeatFxFired = true;
            state.socialLastLoopFxAt = sec;
          }
        }
        // An out-of-surface target is deliberately not acknowledged: timeout is authoritative.
        done = Math.abs(state.x - action.x) < 0.1;
      } else {
        const duration = action.loop ? action.sec ?? CLIP_DURATIONS_SEC[action.clip] : CLIP_DURATIONS_SEC[action.clip];
        const sec = state.socialActionSec ?? 0;
        const t = Math.min(1, sec / Math.max(0.001, duration));
        if (!state.socialBeatFxFired) {
          if (action.propFx) {
            emitPropFx(state, action.propFx.id, action.propFx.kind);
            state.socialBeatFxFired = true;
          }
          if (action.fx) {
            pushFx({ kind: action.fx, x: state.x, y: state.y - dims.hitH, count: 1 });
            state.socialBeatFxFired = true;
          }
        }
        if (action.triggerCamera && !state.socialBeatCamFired) {
          state.socialBeatCamFired = true;
          pushFx({ kind: 'flash', x: action.triggerCamera.x, y: action.triggerCamera.y, count: 1 });
          state.cameraTriggerEvent = action.triggerCamera;
        }
        if (action.toySwatFacing && !state.socialBeatSwatFired && sec >= 0.2) {
          state.socialBeatSwatFired = true;
          toyReaction = { kind: 'swat_yarn', facing: action.toySwatFacing };
        }
        if (action.x !== undefined && (action.clip === 'pounce' || action.clip === 'jump_up' || action.clip === 'hop_down')) {
          const surface = currentSurfaceBounds(state, segments, areas, input.orb, dims);
          const target = clamp(action.x, surface.x1 + dims.edgeMargin, surface.x2 - dims.edgeMargin);
          state.x = (state.socialStartX ?? state.x) + (target - (state.socialStartX ?? state.x)) * t;
        }
        if (action.y !== undefined || action.arcY !== undefined) {
          const sy = state.socialStartY ?? state.y;
          const ty = action.y ?? sy;
          const arc = action.arcY ?? 0;
          state.y = sy + (ty - sy) * t - arc * 4 * t * (1 - t);
        }
        done = sec >= duration;
        if (done && action.landPropFx && state.socialBeatDone !== directive.token) {
          emitPropFx(state, action.landPropFx.id, action.landPropFx.kind);
        }
      }
      if (done) state.socialBeatDone = directive.token;
      else state.socialBeatDone = undefined;
      return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims, toyReaction) };
    }
  }

  if (state.propVisit && stepPropVisit(state, input, dims, areas, dt, pushFx)) return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };

  // 5.5 Rested transitions (rested = visible sleep via lie_down -> sleep; un-resting = wake_up -> stand_up)
  const restedJustDisabled = !input.settings.rested && state.wasRested;
  state.wasRested = input.settings.rested;

  if (restedJustDisabled && (state.mode === 'lie_down' || state.mode === 'sleep' || state.mode === 'nap')) {
    state.mode = 'wake_up';
    state.modeTimer = 0;
    state.oneShotRemaining = CLIP_DURATIONS_SEC.wake_up;
    state.noInteractionSec = 0;
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  // If a suitable bed becomes available after she rested on the floor, wake and walk to it.
  if (restBed && !state.inBedId && !state.hopTargetBedId &&
    (state.mode === 'lie_down' || state.mode === 'sleep' || state.mode === 'nap' || state.mode === 'orb_nap')) {
    state.mode = 'wake_up';
    state.modeTimer = 0;
    state.oneShotRemaining = CLIP_DURATIONS_SEC.wake_up;
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  // 6. Interruptions for sleep / idle variety / peek_down before advancing their timers
  if (state.mode === 'lie_down' || state.mode === 'sleep' || state.mode === 'nap') {
    if (input.focusRunning && input.orb && !input.orb.open && !state.perchedOnOrb && !state.ownerBed && !restBedPriority) {
      state.mode = 'orb_attend';
      state.modeTimer = 0;
      state.noInteractionSec = 0;
    } else if (!input.settings.rested) {
      // N1: tired (Needs on), she sleeps through toys and the cursor going by; a tap or a call still wakes her.
      const deepSleep = needsOn && state.energy < DEEP_SLEEP_ENERGY;
      let shouldWake = Boolean(((input.toy && !deepSleep) || state.goal?.kind === 'call') && !input.focusRunning);
      if (!shouldWake && input.cursor && !input.focusRunning && !deepSleep) {
        const distToCursor = Math.hypot(
          input.cursor.x - state.x,
          input.cursor.y - (state.y - dims.hitH * 0.5),
        );
        if (distToCursor < 220 * dims.scale && (cursorApproachedOrMoved || state.cursorStillSec < 1.0)) {
          shouldWake = true;
        }
      }
      if (shouldWake) {
        state.mode = 'wake_up';
        state.modeTimer = 0;
        state.oneShotRemaining = CLIP_DURATIONS_SEC.wake_up;
        state.noInteractionSec = 0;
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
    }
  } else if (
    state.mode === 'sit_down' ||
    state.mode === 'groom' ||
    state.mode === 'scratch_ear' ||
    state.mode === 'look_around' ||
    state.mode === 'peek_down'
  ) {
    if (input.focusRunning && input.orb && !input.orb.open && !state.perchedOnOrb && !state.ownerBed && !restBedPriority) {
      state.mode = 'orb_attend';
      state.modeTimer = 0;
    } else if (input.toy && !input.focusRunning && !input.settings.rested) {
      state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
      state.modeTimer = 0;
    } else if (input.settings.followCursor && !input.settings.quiet && !input.settings.rested && input.cursor) {
      const distToCursor = Math.hypot(
        input.cursor.x - state.x,
        input.cursor.y - (state.y - dims.hitH * 0.5),
      );
      if (state.cursorSpeed >= 650 || (distToCursor <= dims.watchRadius && cursorApproachedOrMoved)) {
        state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
        state.modeTimer = 0;
      }
    }
  } else if (state.mode === 'wake_up' || state.mode === 'stand_up') {
    if (input.focusRunning && input.orb && !input.orb.open && !state.perchedOnOrb && !state.ownerBed && !restBedPriority) {
      state.mode = 'orb_attend';
      state.modeTimer = 0;
    }
  }

  // 6.5 One-shot, chain transitions, and safety-capped mode completion handling
  if (state.mode === 'lie_down') {
    const cap = MODE_SAFETY_CAPS_SEC.lie_down ?? CLIP_DURATIONS_SEC.lie_down + 0.25;
    if (state.modeTimer >= CLIP_DURATIONS_SEC.lie_down || state.modeTimer >= cap) {
      state.mode = 'sleep';
      state.modeTimer = 0;
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  if (state.mode === 'sleep' || state.mode === 'nap') {
    // N1: a tired pet sleeps on until most of her energy is back (still at most six idle naps long).
    const stillTired = needsOn && state.energy < WAKE_ENERGY && state.modeTimer < MAX_IDLE_SLEEP_SEC * 6;
    if (!input.settings.rested && state.modeTimer >= MAX_IDLE_SLEEP_SEC && !stillTired) {
      state.mode = 'wake_up';
      state.modeTimer = 0;
      state.oneShotRemaining = CLIP_DURATIONS_SEC.wake_up;
      state.noInteractionSec = 0;
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  if (state.mode === 'wake_up') {
    if (input.settings.rested && !restBedPriority) {
      state.mode = 'lie_down';
      state.modeTimer = 0;
      return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
    }
    const cap = MODE_SAFETY_CAPS_SEC.wake_up ?? CLIP_DURATIONS_SEC.wake_up + 0.25;
    if (state.modeTimer >= CLIP_DURATIONS_SEC.wake_up || state.modeTimer >= cap) {
      state.mode = 'stand_up';
      state.modeTimer = 0;
      state.oneShotRemaining = CLIP_DURATIONS_SEC.stand_up;
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  if (state.mode === 'stand_up') {
    const cap = MODE_SAFETY_CAPS_SEC.stand_up ?? CLIP_DURATIONS_SEC.stand_up + 0.25;
    if (state.modeTimer >= CLIP_DURATIONS_SEC.stand_up || state.modeTimer >= cap) {
      state.idleVarietyCooldownSec = input.settings.quiet ? 6 : MIN_IDLE_VARIETY_GAP_SEC;
      if (state.perchedOnOrb) {
        if (input.focusRunning && input.orb && !input.orb.open && !restBedPriority) {
          state.mode = 'perch_sit';
          state.modeTimer = 0;
          state.stateDuration = 1.0;
        } else {
          descendFromOrb(state, input, dims);
        }
      } else {
        state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
        state.modeTimer = 0;
        state.stateDuration = rngRange(state, 3.0, 6.5);
      }
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  if (state.mode === 'sit_down') {
    const cap = MODE_SAFETY_CAPS_SEC.sit_down ?? CLIP_DURATIONS_SEC.sit_down + 0.25;
    if (state.modeTimer >= CLIP_DURATIONS_SEC.sit_down || state.modeTimer >= cap) {
      state.mode = state.nextSitAction;
      state.modeTimer = 0;
      if (state.nextSitAction === 'groom') {
        state.stateDuration = CLIP_DURATIONS_SEC.groom * (nextRng(state) < 0.4 ? 2 : 1);
      } else if (state.nextSitAction === 'look_around') {
        state.stateDuration = CLIP_DURATIONS_SEC.look_around * (input.settings.quiet && nextRng(state) < 0.45 ? 2 : 1);
      } else {
        state.stateDuration = CLIP_DURATIONS_SEC.scratch_ear;
      }
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  if (state.mode === 'groom' || state.mode === 'scratch_ear' || state.mode === 'look_around') {
    const cap = MODE_SAFETY_CAPS_SEC[state.mode] ?? 5.5;
    if (state.modeTimer >= state.stateDuration || state.modeTimer >= cap) {
      state.mode = 'stand_up';
      state.modeTimer = 0;
      state.oneShotRemaining = CLIP_DURATIONS_SEC.stand_up;
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  if (state.mode === 'peek_down') {
    const cap = MODE_SAFETY_CAPS_SEC.peek_down ?? 4.5;
    if (state.modeTimer >= state.stateDuration || state.modeTimer >= cap) {
      state.peekCooldownSec = PEEK_DOWN_COOLDOWN_SEC;
      state.mode = state.perchedOnOrb || state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
      state.modeTimer = 0;
      state.stateDuration = rngRange(state, 3.0, 6.0);
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  if (state.mode === 'land_ledge') {
    state.oneShotRemaining -= dt;
    const cap = MODE_SAFETY_CAPS_SEC.land_ledge ?? CLIP_DURATIONS_SEC.land_ledge + 0.25;
    if (state.oneShotRemaining <= 0 || state.modeTimer >= cap) {
      state.oneShotRemaining = 0;
      state.nudgeBoat = false;
      if (state.perchedOnOrb) {
        if (input.focusRunning && input.orb && !input.orb.open && !restBedPriority) {
          state.mode = 'perch_sit';
          state.modeTimer = 0;
          state.stateDuration = 1.0;
        } else {
          descendFromOrb(state, input, dims);
        }
      } else if (state.perchedWindowId !== null) {
        const win = input.windows.find((w) => w.id === state.perchedWindowId);
        if (win) {
          state.mode = 'perch_walk';
          state.walkTargetX = clamp(
            state.x + (nextRng(state) < 0.5 ? -80 * dims.scale : 80 * dims.scale),
            win.x + dims.edgeMargin,
            win.x + win.w - dims.edgeMargin,
          );
          state.walkTargetY = null;
          state.modeTimer = 0;
          state.stateDuration = rngRange(state, 2.5, 5.5);
        } else {
          enterFall(state, input, areas, dims);
        }
      } else if (input.focusRunning && input.orb && !input.orb.open && !state.ownerBed && !restBedPriority) {
        state.mode = 'orb_attend';
        state.modeTimer = 0;
        state.stateDuration = rngRange(state, 3.5, 7.5);
      } else {
        state.mode = 'ground_idle';
        state.modeTimer = 0;
        state.stateDuration = rngRange(state, 3.5, 7.5);
      }
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  if (
    state.mode === 'swat' ||
    state.mode === 'run_stop' ||
    state.mode === 'land' ||
    state.mode === 'celebrate' ||
    (state.mode === 'petted' && state.petClip === 'boop')
  ) {
    if (state.mode === 'celebrate' && state.jiggleSec > 0) {
      // Pudding jiggle: wiggle first; the hop (and its clock) starts when the wiggle ends, with a sparkle.
      state.jiggleSec = Math.max(0, state.jiggleSec - dt);
      state.modeTimer = 0;
      if (state.jiggleSec === 0) pushFx({ kind: 'sparkle', x: state.x, y: state.y - dims.hitH * 0.8, count: 5 });
      return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
    }
    state.oneShotRemaining -= dt;
    const cap = MODE_SAFETY_CAPS_SEC[state.mode] ?? 1.5;
    if (state.oneShotRemaining <= 0 || state.modeTimer >= cap) {
      state.oneShotRemaining = 0;
      state.nudgeBoat = false;
      if (state.perchedOnOrb) {
        if (input.focusRunning && input.orb && !input.orb.open && !restBedPriority) {
          state.mode = 'perch_sit';
          state.modeTimer = 0;
          state.stateDuration = 1.0;
        } else {
          descendFromOrb(state, input, dims);
        }
      } else if (input.focusRunning && input.orb && !input.orb.open && !state.ownerBed && !restBedPriority) {
        state.mode = 'orb_attend';
        state.modeTimer = 0;
        state.stateDuration = rngRange(state, 3.5, 7.5);
      } else {
        state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
        state.modeTimer = 0;
        state.stateDuration = rngRange(state, 3.5, 7.5);
      }
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  if (state.mode === 'petted') {
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  // 7. Airborne states: fall, hop_up, pounce
  if (state.mode === 'fall') {
    // Clamp into work-area union if monitor disappeared horizontally under her
    if (!areas.some((wa) => state.x >= wa.x && state.x <= wa.x + wa.w)) {
      const nearest = nearestWorkArea(state.x, state.y, areas);
      const margin = effectiveGroundMargin(nearest, dims);
      state.x = clamp(state.x, nearest.x + margin, nearest.x + nearest.w - margin);
      state.fallVx = 0;
      if (state.y > nearest.y + nearest.h) {
        state.y = Math.max(nearest.y, nearest.y + nearest.h - Math.min(36 * dims.scale, nearest.h * 0.25));
      }
    }
    if (state.fallVx !== 0) {
      const nextX = state.x + state.fallVx * dt;
      if (areas.some((wa) => nextX >= wa.x + dims.edgeMargin && nextX <= wa.x + wa.w - dims.edgeMargin)) {
        state.x = nextX;
      } else {
        state.fallVx = 0;
      }
    }

    state.fallVy += GRAVITY_PX * dt;
    const prevY = state.y;
    state.y += state.fallVy * dt;
    const fallWindows =
      state.ignoreFallWindowId !== null
        ? input.windows.filter((w) => w.id !== state.ignoreFallWindowId)
        : input.windows;
    const orbLanding = input.focusRunning && input.orb && !input.orb.open ? input.orb : null;
    // Owner drop with items placed: free item tops are landing surfaces too (BRIEF-I5 s7).
    const dropPlay = state.dropFromY !== undefined && canDropPlay(input);
    if (state.dropFromY !== undefined) {
      // The owner can close the lid while the pet is already descending into the opening.
      const box = closedBoxAtDrop(input, state.x, prevY - dims.hitH * 0.45, prevY, dims);
      if (box && prevY >= box.petTopY! && landOnPropTop(state, box, state.dropFromY, input, dims, areas)) {
        state.dropFromY = undefined;
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
    }
    const below = state.dropFromY !== undefined
      ? ownerDropSurface(state.x, prevY, fallWindows, areas, dims, orbLanding,
        petDropSurfaces(input, dropFootPad(dims), !dropPlay))
      : nearestSurfaceBelow(state.x, prevY, fallWindows, areas, dims.perchMinWidth, orbLanding, dims.orbSitOffsetY);
    const nearestBelow = nearestWorkArea(state.x, state.y, areas);
    const fellPastShallowMonitor = prevY > below.y && state.y >= nearestBelow.y + nearestBelow.h;
    const fallTimedOut = state.modeTimer >= (MODE_SAFETY_CAPS_SEC.fall ?? 6.0);
    if (state.y >= below.y || fellPastShallowMonitor || fallTimedOut) {
      const targetSurface = fellPastShallowMonitor ? groundSurfaceForMonitor(nearestBelow) : below;
      const dropFromY = state.dropFromY;
      state.dropFromY = undefined;
      const topProp = dropFromY !== undefined && targetSurface.kind === 'prop'
        ? dropProps(input).find((p) => p.id === targetSurface.propId) : undefined;
      if (topProp && dropFromY !== undefined && landOnPropTop(state, topProp, dropFromY, input, dims, areas)) {
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
      state.y = targetSurface.y;
      state.x = clamp(state.x, targetSurface.x1 + dims.edgeMargin, targetSurface.x2 - dims.edgeMargin);
      state.fallVy = 0;
      state.fallVx = 0;
      state.fallShortHop = false;
      state.ignoreFallWindowId = null;
      if (targetSurface.kind === 'orb' && input.orb) {
        state.perchedOnOrb = true;
        state.perchedOrbX = input.orb.x;
        state.perchedOrbY = input.orb.y;
        state.perchedWindowId = null;
      } else if (targetSurface.kind === 'window' && targetSurface.windowId !== undefined) {
        const win = input.windows.find((w) => w.id === targetSurface.windowId);
        if (win) {
          state.perchedWindowId = win.id;
          state.perchedWinX = win.x;
          state.perchedWinY = win.y;
        }
      }
      state.squash = -0.22;
      state.mode = 'land';
      state.modeTimer = 0;
      state.oneShotRemaining = 0.55;
      pushFx({ kind: 'sparkle', x: state.x, y: state.y - 8, count: 3 });
      if (dropPlay && dropFromY !== undefined && targetSurface.kind === 'ground') {
        const target = dropFloorTarget(state, dropFromY, targetSurface.y, input, dims);
        if (target) startDropPlay(state, target.prop, target.landing, state.y - dropFromY, input, dims, areas);
      }
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  if (state.mode === 'hop_up') {
    if (state.hopTargetOrb) {
      if (!input.focusRunning || !input.orb || input.orb.open) {
        state.hopTargetOrb = false;
        enterFall(state, input, areas, dims);
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
      state.hopTargetX = orbCenterX(input.orb);
      state.hopTargetY = orbTopY(input.orb, dims);
    }
    if (state.hopTargetBedId !== null) {
      const tb = findBed(input, state.hopTargetBedId);
      if (!tb) {
        state.hopTargetBedId = null;
        enterFall(state, input, areas, dims);
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
      state.hopTargetX = tb.x;
      state.hopTargetY = tb.feetY;
    }

    state.hopElapsed += dt;
    const hopTimedOut = state.hopElapsed >= (MODE_SAFETY_CAPS_SEC.hop_up ?? 2.0);
    const t = hopTimedOut ? 1 : Math.min(1, state.hopElapsed / Math.max(0.05, state.hopDuration));
    state.x = state.hopStartX + (state.hopTargetX - state.hopStartX) * t;
    const baseY = state.hopStartY + (state.hopTargetY - state.hopStartY) * t;
    const dy = Math.abs(state.hopTargetY - state.hopStartY);
    const arc = state.hopLandOnFinish
      ? Math.max(48 * dims.scale, Math.min(200 * dims.scale, dy * 0.45 + 24 * dims.scale))
      : Math.max(42 * dims.scale, Math.min(140 * dims.scale, dy * 0.28));
    state.y = baseY - arc * 4 * t * (1 - t);
    if (t >= 1) {
      state.x = state.hopTargetX;
      state.y = state.hopTargetY;
      if (state.hopTargetOrb && input.orb && !input.orb.open && input.focusRunning) {
        state.hopTargetOrb = false;
        state.hopLandOnFinish = false;
        state.perchedOnOrb = true;
        state.perchedWindowId = null;
        state.perchedOrbX = input.orb.x;
        state.perchedOrbY = input.orb.y;
        state.squash = -0.18;
        state.mode = 'land_ledge';
        state.modeTimer = 0;
        state.oneShotRemaining = CLIP_DURATIONS_SEC.land_ledge;
      } else if (state.hopTargetBedId !== null) {
        // Into the bed: a soft landing, then she naps or sits (see the in-bed step).
        const tb = findBed(input, state.hopTargetBedId);
        state.hopTargetBedId = null;
        state.hopLandOnFinish = false;
        if (tb) {
          state.inBedId = tb.id;
          state.bedLastX = tb.x;
          state.bedLastFeetY = tb.feetY;
          state.x = tb.x;
          state.y = tb.feetY;
          state.squash = -0.16;
          state.mode = 'land';
          state.modeTimer = 0;
          state.oneShotRemaining = 0.45;
        } else {
          enterFall(state, input, areas, dims);
        }
      } else if (state.hopTargetWindowId !== null) {
        state.hopTargetOrb = false;
        state.hopLandOnFinish = false;
        const win = input.windows.find((w) => w.id === state.hopTargetWindowId);
        state.hopTargetWindowId = null;
        if (win) {
          state.perchedWindowId = win.id;
          state.perchedWinX = win.x;
          state.perchedWinY = win.y;
          state.squash = -0.18;
          state.mode = 'land_ledge';
          state.modeTimer = 0;
          state.oneShotRemaining = CLIP_DURATIONS_SEC.land_ledge;
        } else {
          enterFall(state, input, areas, dims);
        }
      } else if (state.hopLandOnFinish) {
        state.hopTargetOrb = false;
        state.hopLandOnFinish = false;
        state.hopFromBedId = null;
        if (!monitorAt(state.x, state.y, areas)) {
          relocateGroundIntoWorkAreas(state, areas, dims);
        } else {
          state.squash = -0.22;
          state.mode = 'land_ledge';
          state.modeTimer = 0;
          state.oneShotRemaining = CLIP_DURATIONS_SEC.land_ledge;
          pushFx({ kind: 'sparkle', x: state.x, y: state.y - 8, count: 3 });
        }
      } else {
        state.hopTargetOrb = false;
        state.mode = 'ground_idle';
        state.modeTimer = 0;
      }
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  if (state.mode === 'pounce') {
    state.pounceElapsed += dt;
    const pounceTimedOut = state.modeTimer >= (MODE_SAFETY_CAPS_SEC.pounce ?? 1.5);
    const t = pounceTimedOut ? 1 : Math.min(1, state.pounceElapsed / Math.max(0.05, state.pounceDuration));
    state.x = state.pounceStartX + (state.pounceTargetX - state.pounceStartX) * t;
    const arc = 48 * dims.scale;
    state.y = state.pounceStartY - arc * 4 * t * (1 - t);
    if (t >= 1) {
      state.x = state.pounceTargetX;
      state.y = state.pounceStartY;
      state.squash = -0.20;
      if (state.pounceSource === 'feather' && input.toy?.kind === 'feather') {
        const catchHoriz = Math.abs(input.toy.x - state.x);
        const catchHeight = state.y - input.toy.y;
        if (catchHoriz <= 115 * dims.scale && catchHeight <= 140 * dims.scale) {
          const res = state.mood.played();
          pushFx({ kind: 'heart', x: state.x, y: state.y - dims.hitH * 0.85, count: res.heartsToSpawn });
          toyReaction = { kind: 'catch_feather', facing: state.facing };
          state.toyActionCooldownSec = 1.25;
          state.mode = 'celebrate';
          state.modeTimer = 0;
          state.oneShotRemaining = 0.72;
          state.pounceSource = 'cursor';
          return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims, toyReaction) };
        }
      }
      state.pounceSource = 'cursor';
      state.mode = 'land';
      state.modeTimer = 0;
      state.oneShotRemaining = 0.55;
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims, toyReaction) };
  }

  // 7.5 Edge jump crouch wind-up (higher reachable monitor: crouch -> hop_up -> land_ledge)
  if (state.mode === 'crouch' && state.crouchSource === 'edge_jump') {
    if (state.modeTimer >= 0.28) {
      state.crouchSource = 'cursor';
      if (!monitorAt(state.hopTargetX, state.hopTargetY, areas)) {
        relocateGroundIntoWorkAreas(state, areas, dims);
      } else {
        state.hopStartX = state.x;
        state.hopStartY = state.y;
        state.hopElapsed = 0;
        const rise = Math.abs(state.hopTargetY - state.hopStartY);
        state.hopDuration = clamp(0.42 + rise * 0.001, 0.42, 0.72);
        state.hopTargetWindowId = null;
        state.hopTargetOrb = false;
        state.hopLandOnFinish = true;
        state.facing = state.hopTargetX >= state.x ? 1 : -1;
        state.mode = 'hop_up';
        state.modeTimer = 0;
      }
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }
  if (state.mode === 'crouch' && state.modeTimer >= (MODE_SAFETY_CAPS_SEC.crouch ?? 1.5)) {
    state.crouchSource = 'cursor';
    state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
    state.modeTimer = 0;
    state.stateDuration = rngRange(state, 3, 6);
  }

  // 8. Focus running -> walk along current surface under orb, hop up onto orb, sit ~1s, then sleep on top
  // (unless the owner put her to bed: then she naps there through the session).
  if (input.focusRunning && !restBedPriority && !(state.ownerBed && (state.inBedId !== null || state.hopTargetBedId !== null))) {
    if (input.orb && !input.orb.open && state.inBedId !== null && !state.ownerBed) {
      // Focus beats the bed: hop out toward the orb first.
      const bed = findBed(input, state.inBedId);
      if (bed) {
        leaveBed(state, bed, areas, dims, orbCenterX(input.orb));
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
      state.inBedId = null;
    }
    if (input.orb && !input.orb.open) {
      if (state.perchedOnOrb) {
        if (state.mode === 'ride') {
          if (state.rideGraceSec <= 0) {
            state.mode = 'perch_sit';
            state.modeTimer = 0;
            state.stateDuration = 1.0;
          }
          return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
        }
        if (state.mode === 'perch_sit') {
          const orbSurf = orbSurface(input.orb, dims.orbSitOffsetY);
          const orbEdge = orbSurf ? isNearPerchEnd(state.x, orbSurf, dims) : { near: false, side: 1 as const };
          if (orbEdge.near && state.peekCooldownSec <= 0 && nextRng(state) < 0.35) {
            state.facing = orbEdge.side;
            state.mode = 'peek_down';
            state.modeTimer = 0;
            state.stateDuration = rngRange(state, CLIP_DURATIONS_SEC.peek_down, CLIP_DURATIONS_SEC.peek_down * 1.5);
            return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
          }
          if (state.modeTimer >= 1.0) {
            state.mode = 'orb_nap';
            state.modeTimer = 0;
          }
          return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
        }
        if (state.mode !== 'orb_nap') {
          state.mode = 'perch_sit';
          state.modeTimer = 0;
          state.stateDuration = 1.0;
        }
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }

      const surface = currentSurfaceBounds(state, segments, areas, null, dims);
      state.y = surface.y;
      const targetOrbX = orbCenterX(input.orb);
      const targetOrbY = orbTopY(input.orb, dims);

      if (state.perchedWindowId === null) {
        const currWa = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);
        const orbWa = monitorAt(targetOrbX, targetOrbY, areas) ?? nearestWorkArea(targetOrbX, targetOrbY, areas);
        if (orbWa !== currWa) {
          let arrivedAtEdge = false;
          state.mode = 'orb_attend';
          // Another screen is always a long trip: run there.
          updateGait(state, Math.max(Math.abs(targetOrbX - state.x), RUN_ENTER_PX * dims.scale), dims);
          stepGroundEdgeMove(state, targetOrbX, orbWa.y + orbWa.h, gaitSpeed(state, dims), areas, dims, dt, {
            isFollowTarget: true,
            onArrive: () => {
              arrivedAtEdge = true;
            },
          });
          if (!arrivedAtEdge || state.mode !== 'orb_attend') {
            return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
          }
          // The orb's screen can't be walked to (floor too high to hop, screen above/below,
          // or a gap between screens). She is at the closest point she can reach: take one
          // big leap straight onto the orb instead of sitting at the edge forever.
          startOrbHop(state, targetOrbX, targetOrbY);
          return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
        }
      }

      const walkX = clamp(targetOrbX, surface.x1 + dims.edgeMargin, surface.x2 - dims.edgeMargin);
      const dx = walkX - state.x;

      if (Math.abs(dx) > 4) {
        if (state.mode !== 'orb_attend') state.gait = 'walk';
        state.mode = 'orb_attend';
        state.facing = dx >= 0 ? 1 : -1;
        updateGait(state, dx, dims);
        const stepDist = gaitSpeed(state, dims) * dt;
        state.x += Math.abs(dx) <= stepDist ? dx : Math.sign(dx) * stepDist;
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }

      state.x = walkX;
      // If perched on a window far horizontally from the orb, step off to ground first.
      if (state.perchedWindowId !== null && Math.abs(targetOrbX - state.x) > 220 * dims.scale) {
        state.ignoreFallWindowId = state.perchedWindowId;
        state.perchedWindowId = null;
        enterFall(state, input, areas, dims);
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
      // If perched on a window directly above the orb, fall onto the orb.
      if (targetOrbY > state.y + 4 && Math.abs(targetOrbX - state.x) <= input.orb.w / 2 + 24) {
        state.ignoreFallWindowId = state.perchedWindowId;
        state.perchedWindowId = null;
        enterFall(state, input, areas, dims);
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }

      startOrbHop(state, targetOrbX, targetOrbY);
      return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
    }

    // Orb open or absent during focus: stay off the orb
    if (state.perchedOnOrb) {
      descendFromOrb(state, input, dims);
      return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
    }
    if (state.mode === 'orb_attend' || state.mode === 'orb_nap') {
      state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
      state.modeTimer = 0;
    }
  } else {
    if (state.perchedOnOrb) {
      if (descendFromOrb(state, input, dims)) {
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
    } else if (state.mode === 'orb_attend' || state.mode === 'orb_nap') {
      const below = nearestSurfaceBelow(state.x, state.y, input.windows, areas, dims.perchMinWidth);
      if (state.y < below.y - 6) {
        enterFall(state, input, areas, dims);
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
      state.y = below.y;
      state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
      state.modeTimer = 0;
      state.stateDuration = rngRange(state, 3, 6);
    }
  }

  // 9. Ride settle
  if (state.mode === 'ride') {
    if (state.rideGraceSec <= 0) {
      state.mode = 'perch_sit';
      state.modeTimer = 0;
      state.stateDuration = state.perchedOnOrb ? 1.0 : rngRange(state, 3, 6);
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  // 9.5 Rested gate (when not attending orb, sleep visibly via lie_down -> sleep).
  // With a bed out she goes to it first and sleeps there.
  if (input.settings.rested) {
    if (state.inBedId === null && state.bedVisitCooldownSec <= 0) {
      const bed = (state.goal?.kind === 'bed' ? findBed(input, state.goal.bedId) : null) ?? restBed;
      if (bed) {
        if (state.goal?.kind !== 'bed' || state.goal.bedId !== bed.id || state.goal.purpose !== 'nap') {
          state.goal = { kind: 'bed', x: bed.x, y: bed.y, windowId: null, elapsed: 0, bedId: bed.id, purpose: 'nap' };
        }
        if (!GOAL_FREE_MODES.has(state.mode)) {
          state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
          state.modeTimer = 0;
        }
        stepGoal(state, input, segments, areas, dims, dt, pushFx);
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
    }
    state.mode = 'lie_down';
    state.bedPurpose = 'awake';
    state.modeTimer = 0;
    state.oneShotRemaining = CLIP_DURATIONS_SEC.lie_down;
    state.stretchPlaying = false;
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  // 9.7 In a bed: nap or sit as planned, watch the cursor a little, then hop out.
  // Anything that wants her elsewhere (a call, a window, a toy) gets her out first.
  if (state.inBedId !== null) {
    const bed = findBed(input, state.inBedId);
    if (bed) {
      const g = state.goal;
      const wantsOut = (g !== null && !(g.kind === 'bed' && g.bedId === bed.id)) || Boolean(input.toy);
      if (wantsOut) {
        let towardX: number | undefined;
        if (input.toy) towardX = input.toy.x;
        else if (g?.kind === 'window') {
          const win = input.windows.find((w) => w.id === g.windowId);
          if (win) towardX = win.x + win.w / 2;
        } else if (g) towardX = g.kind === 'bed' ? findBed(input, g.bedId)?.x ?? g.x : g.x;
        leaveBed(state, bed, areas, dims, towardX);
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
      if (g?.kind === 'bed') state.goal = null;
      if (state.bedPurpose === 'nap' || state.noInteractionSec >= NAP_IDLE_SECONDS) {
        state.bedPurpose = 'awake';
        state.mode = 'lie_down';
        state.modeTimer = 0;
        state.oneShotRemaining = CLIP_DURATIONS_SEC.lie_down;
        state.stretchPlaying = false;
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
      if (state.bedPurpose === 'sit') {
        state.bedPurpose = 'awake';
        const pick = nextRng(state);
        state.nextSitAction = pick < 0.5 ? 'look_around' : 'groom';
        state.mode = 'sit_down';
        state.modeTimer = 0;
        state.oneShotRemaining = CLIP_DURATIONS_SEC.sit_down;
        state.stretchPlaying = false;
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
      // Awake in the bed: look at the cursor if it is near, and get up after a short while.
      if (state.mode !== 'ground_idle') {
        state.mode = 'ground_idle';
        state.modeTimer = 0;
        state.stateDuration = rngRange(state, 2.0, 4.5);
      }
      if (input.cursor && input.settings.followCursor && !input.settings.quiet) {
        const near = Math.hypot(input.cursor.x - state.x, input.cursor.y - (state.y - dims.hitH * 0.5)) <= dims.watchRadius;
        if (near) {
          state.facing = input.cursor.x >= state.x ? 1 : -1;
          state.lookYawDeg = clamp((input.cursor.x - state.x) * 0.08, -18, 18);
        } else {
          state.lookYawDeg = 0;
        }
      }
      if (state.modeTimer >= state.stateDuration) {
        leaveBed(state, bed, areas, dims);
      }
      return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
    }
    state.inBedId = null;
  }

  // 10. Current surface bounds (must never leave surface via cursor play)
  const surface = currentSurfaceBounds(state, segments, areas, input.orb, dims);
  state.y = surface.y;
  const currWa = monitorAt(state.x, state.y, areas) ?? nearestWorkArea(state.x, state.y, areas);

  // Avoid covering open orb fan/panel when standing on a surface near it
  if (input.orb?.open && state.perchedWindowId === null) {
    const orbLeft = input.orb.x - dims.orbFanClearance;
    const orbRight = input.orb.x + input.orb.w + dims.orbFanClearance;
    const orbTop = input.orb.y - dims.orbFanClearance;
    const orbBottom = input.orb.y + input.orb.h + dims.orbFanClearance;
    if (state.x > orbLeft && state.x < orbRight && state.y > orbTop && state.y < orbBottom) {
      state.mode = 'ground_walk';
      state.walkTargetX = computeAvoidOrbX(input.orb, surface, state.x, dims);
      state.walkTargetY = currWa.y + currWa.h;
    }
  }

  // 10.3 Pair approach (multi-pet only): take a director hint as a 'peer' goal, follow the
  // partner while it moves, and drop the goal when the director withdraws it.
  const approach = input.approach;
  if (approach) {
    if (state.goal?.kind === 'peer' && state.approachToken === approach.token) {
      state.goal = { ...state.goal, x: approach.x, y: approach.y, windowId: approach.windowId, faceX: approach.faceX };
    } else if (!state.goal && state.approachToken !== approach.token && APPROACH_FREE_MODES.has(state.mode) && state.inBedId === null &&
      !state.perchedOnOrb && !input.focusRunning && !input.settings.rested) {
      state.goal = { kind: 'peer', x: approach.x, y: approach.y, windowId: approach.windowId, elapsed: 0, faceX: approach.faceX };
      state.approachToken = approach.token;
    }
  } else if (state.goal?.kind === 'peer') {
    state.goal = null;
    if (state.mode === 'go_to') { state.mode = 'ground_idle'; state.modeTimer = 0; }
  }

  // 10.4 Goal travel: called by a mouse shake, or going to see the window you clicked.
  if (state.goal) {
    if (input.focusRunning || (state.goal.kind !== 'call' && state.goal.kind !== 'peer' && input.toy)) {
      state.goal = null;
      if (state.mode === 'go_to') {
        state.mode = 'ground_idle';
        state.modeTimer = 0;
      }
    } else if (GOAL_FREE_MODES.has(state.mode)) {
      stepGoal(state, input, segments, areas, dims, dt, pushFx);
      return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
    }
  }

  // 10.5 Active toy play (yarn ball, feather wand, fish treat)
  const toyStep = handleToyInteraction(state, input, surface, segments, areas, dims, dt, pushFx);
  if (toyStep.earlyReturn) {
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims, toyStep.toyReaction) };
  }

  // 11. Cursor play (when enabled, not quiet, and no toy taking attention)
  const cursorActive = !toyStep.handled && input.settings.followCursor && !input.settings.quiet && input.cursor !== null;
  if (cursorActive && input.cursor) {
    const cx = input.cursor.x + peerTargetOffset(input, dims);
    const cy = input.cursor.y;
    const catCenterY = state.y - dims.hitH * 0.5;
    const distToCursor = Math.hypot(cx - state.x, cy - catCenterY);
    const cursorWa = monitorAt(cx, cy, areas);
    const crossMonitorCursor = state.perchedWindowId === null && cursorWa !== currWa;

    if (state.mode === 'crouch') {
      state.facing = cx >= state.x ? 1 : -1;
      if (state.modeTimer >= 0.42) {
        state.playCooldownSec = rngRange(state, 8, 20);
        if (distToCursor < 75 * dims.scale && nextRng(state) < 0.28) {
          state.mode = 'swat';
          state.oneShotRemaining = 0.62;
        } else {
          state.mode = 'pounce';
          state.pounceStartX = state.x;
          state.pounceStartY = state.y;
          const margin = state.perchedWindowId === null ? effectiveGroundMargin(currWa, dims) : dims.edgeMargin;
          state.pounceTargetX = clamp(cx, surface.x1 + margin, surface.x2 - margin);
          state.pounceElapsed = 0;
          state.pounceDuration = 0.55;
        }
      }
      return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
    }

    // A cursor already on the cat is a stroke or a tap, not a toy to pounce on.
    const catBox = computeInteractiveRect(state.x, state.y, dims);
    const pad = Math.round(16 * dims.scale);
    const cursorOnCat =
      cx >= catBox.x - pad && cx <= catBox.x + catBox.w + pad &&
      cy >= catBox.y - pad && cy <= catBox.y + catBox.h + pad;

    if (
      state.cursorSpeed >= 650 &&
      distToCursor < 220 * dims.scale &&
      !cursorOnCat &&
      state.playCooldownSec <= 0
    ) {
      state.mode = 'crouch';
      state.crouchSource = 'cursor';
      state.modeTimer = 0;
      state.facing = cx >= state.x ? 1 : -1;
      return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
    }

    // Once she's chasing a still cursor she sees it through, even after crossing onto its
    // screen (where it is no longer "cross-monitor" but still beyond the watch radius).
    const canFollowCursor =
      Math.hypot(input.cursor.x-state.x, cy-catCenterY) <= dims.watchRadius ||
      ((crossMonitorCursor || state.mode === 'chase') && state.cursorStillSec >= 2.0);

    if (canFollowCursor) {
      state.facing = cx >= state.x ? 1 : -1;
      const localDx = cx - state.x;
      state.lookYawDeg = clamp(localDx * 0.08, -18, 18);

      if (state.cursorStillSec >= 2.0) {
        if (state.perchedWindowId !== null) {
          const clampedTargetX = clamp(cx, surface.x1 + dims.edgeMargin, surface.x2 - dims.edgeMargin);
          const horizDist = Math.abs(clampedTargetX - state.x);
          if (horizDist > 42 * dims.scale) {
            state.mode = 'chase';
            state.walkTargetX = clampedTargetX;
            state.walkTargetY = null;
          } else {
            state.mode = 'perch_sit';
            state.stretchPlaying = false;
          }
        } else {
          const resolved = resolveReachableGroundTarget(currWa, cx, cy, areas, dims);
          const stopThreshold = resolved.reachable ? (input.others?.length ? 12 : 42) * dims.scale : 4;
          const needsMove =
            resolved.firstSide !== null || Math.abs(resolved.targetX - state.x) > stopThreshold;
          if (needsMove) {
            state.mode = 'chase';
            state.walkTargetX = cx;
            state.walkTargetY = cy;
          } else {
            const wasRunning = state.mode === 'chase' && state.gait === 'run';
            if (!resolved.reachable) state.x = resolved.targetX; // last few px to the edge
            state.mode = 'sit';
            state.stretchPlaying = false;
            state.modeTimer = 0;
            if (wasRunning && CLIP_DURATION_MAP.run_stop) {
              state.mode = 'run_stop';
              state.oneShotRemaining = CLIP_DURATIONS_SEC.run_stop;
            }
          }
        }
      } else if (state.mode === 'chase') {
        if (state.perchedWindowId !== null) {
          state.walkTargetX = clamp(cx, surface.x1 + dims.edgeMargin, surface.x2 - dims.edgeMargin);
          state.walkTargetY = null;
        } else {
          state.walkTargetX = cx;
          state.walkTargetY = cy;
        }
      } else if (state.mode !== 'ground_walk' && state.mode !== 'perch_walk') {
        state.mode = 'watch_cursor';
      }
    } else if (state.mode === 'watch_cursor' || state.mode === 'chase') {
      state.lookYawDeg = 0;
      state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
      state.modeTimer = 0;
      state.stateDuration = rngRange(state, 3, 7);
    } else {
      state.lookYawDeg = 0;
    }
  } else if (!toyStep.handled) {
    state.lookYawDeg = 0;
    if (state.mode === 'watch_cursor' || state.mode === 'chase' || state.mode === 'crouch') {
      state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
      state.modeTimer = 0;
    }
  }

  // 12. Walking / Chasing movement along current surface or across reachable monitor edges
  if (state.mode === 'ground_walk' || state.mode === 'perch_walk' || state.mode === 'chase') {
    if (
      (state.mode === 'ground_walk' || state.mode === 'perch_walk') &&
      state.modeTimer >= (MODE_SAFETY_CAPS_SEC[state.mode] ?? 12.0)
    ) {
      state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'ground_idle';
      state.modeTimer = 0;
      state.stateDuration = rngRange(state, 3.0, 6.0);
      return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
    }
    const purposeful = state.mode === 'chase' || toyStep.handled;
    if (state.perchedWindowId === null) {
      // Chasing a cursor or going for a toy may run; idle wandering at most trots.
      updateGait(state, state.walkTargetX - state.x, dims, purposeful ? 'run' : 'trot', purposeful);
    } else {
      // A window top is short: trot when chasing, otherwise walk.
      state.gait = state.mode === 'chase' ? 'trot' : 'walk';
    }
    const speed = gaitSpeed(state, dims);
    if (state.perchedWindowId !== null) {
      const clampedTarget = clamp(state.walkTargetX, surface.x1 + dims.edgeMargin, surface.x2 - dims.edgeMargin);
      const dx = clampedTarget - state.x;
      if (Math.abs(dx) > 2) {
        state.facing = dx >= 0 ? 1 : -1;
        const move = Math.min(Math.abs(dx), speed * dt) * state.facing;
        state.x += move;
      } else {
        state.x = clampedTarget;
        const edge = isNearPerchEnd(state.x, surface, dims);
        if (
          state.mode === 'perch_walk' &&
          edge.near &&
          state.peekCooldownSec <= 0 &&
          !input.focusRunning &&
          nextRng(state) < 0.45
        ) {
          state.facing = edge.side;
          state.mode = 'peek_down';
          state.modeTimer = 0;
          state.stateDuration = rngRange(state, CLIP_DURATIONS_SEC.peek_down, CLIP_DURATIONS_SEC.peek_down * 1.65);
        } else {
          state.mode = 'perch_sit';
          state.modeTimer = 0;
          state.stateDuration = rngRange(state, 3.5, 8.0);
        }
      }
    } else {
      const isFollow = state.mode === 'chase' || toyStep.handled;
      stepGroundEdgeMove(state, state.walkTargetX, state.walkTargetY, speed, areas, dims, dt, {
        isFollowTarget: isFollow,
        onArrive: () => {
          const wasRunning = state.gait === 'run';
          state.mode = state.mode === 'chase' ? 'sit' : 'ground_idle';
          state.stretchPlaying = false;
          state.modeTimer = 0;
          state.stateDuration = rngRange(state, 3.5, 8.0);
          if (wasRunning && CLIP_DURATION_MAP.run_stop) {
            // Brake out of a run instead of snapping into a sit.
            state.mode = 'run_stop';
            state.oneShotRemaining = CLIP_DURATIONS_SEC.run_stop;
          }
        },
      });
    }
    return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
  }

  // Let floor pets notice and explore placed items before auto-perching on windows
  if (
    state.perchedWindowId === null &&
    input.props?.length &&
    (state.mode === 'ground_idle' || state.mode === 'sit') &&
    state.modeTimer >= state.stateDuration
  ) {
    if (beginPropVisit(state, input, dims, areas)) {
      return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
    }
  }

  // 13. Window perching (with 4 s debounce, skipped while attending focus)
  if (
    !input.focusRunning &&
    input.settings.perchOnWindows &&
    segments.length > 0 &&
    state.perchCooldownSec <= 0 &&
    (state.mode === 'ground_idle' || state.mode === 'sit' || state.mode === 'perch_sit')
  ) {
    const localSegments =
      state.perchedWindowId === null
        ? segments.filter((s) => {
            const cx = clamp(state.x, s.x1, s.x2);
            const segWa = monitorAt(cx, s.y, areas);
            return segWa === currWa;
          })
        : segments;
    const candidate = pickBestPerchSegment(state, localSegments);
    if (candidate) {
      const shouldHop =
        state.perchedWindowId === null ||
        (candidate.focused && !segments.find((s) => s.windowId === state.perchedWindowId)?.focused);
      if (shouldHop) {
        state.perchedWindowId = null;
        state.hopStartX = state.x;
        state.hopStartY = state.y;
        state.hopTargetX = chooseAmbientX(state.x, candidate.x1 + dims.edgeMargin, candidate.x2 - dims.edgeMargin, candidate.y, dims, input.others ?? []);
        state.hopTargetY = candidate.y;
        state.hopElapsed = 0;
        state.hopDuration = 0.45;
        state.hopTargetWindowId = candidate.windowId;
        state.hopTargetOrb = false;
        state.hopLandOnFinish = false;
        state.facing = state.hopTargetX >= state.x ? 1 : -1;
        state.perchCooldownSec = PERCH_DEBOUNCE_SECONDS;
        state.mode = 'hop_up';
        state.modeTimer = 0;
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
    }
  }

  // 14. Idle -> sleep / peek_down / sit_down variety / stretch / wander (reachable monitors only)
  if (state.mode === 'ground_idle' || state.mode === 'sit' || state.mode === 'perch_sit') {
    if (state.stretchPlaying && state.modeTimer >= CLIP_DURATIONS_SEC.stretch) {
      state.stretchPlaying = false;
    }
    // N1 low energy: a sleepy stretch first, then the usual nap (in a bed if one is out).
    const sleepy = needsOn && state.energy < LOW_ENERGY && state.awakeSec >= MIN_AWAKE_SEC && !input.toy && !state.goal;
    if (sleepy && !state.sleepyStretched) {
      state.sleepyStretched = true;
      if (state.perchedWindowId === null && !state.perchedOnOrb) {
        state.mode = 'sit';
        state.stretchPlaying = true;
        state.modeTimer = 0;
        state.stateDuration = CLIP_DURATIONS_SEC.stretch + 0.3;
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
    }
    // N1: with Needs on a boredom nap waits until she is a little tired (energy below NAP_ENERGY).
    const boredNap = state.noInteractionSec >= NAP_IDLE_SECONDS && (!needsOn || state.energy < NAP_ENERGY);
    if (boredNap || (sleepy && !state.stretchPlaying)) {
      // Nap time: in a bed if there is one out.
      const bed = state.bedVisitCooldownSec <= 0 ? pickBed(state, input, areas) : null;
      if (bed) {
        state.goal = { kind: 'bed', x: bed.x, y: bed.y, windowId: null, elapsed: 0, bedId: bed.id, purpose: 'nap' };
        state.stretchPlaying = false;
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
      state.mode = 'lie_down';
      state.modeTimer = 0;
      state.oneShotRemaining = CLIP_DURATIONS_SEC.lie_down;
      state.stretchPlaying = false;
      return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
    }
    if (state.modeTimer >= state.stateDuration) {
      // N1 hungry and nothing to eat: a small cozy cue now and then (sits and looks around, toward you).
      if (needsOn && state.fullness < HUNGRY && !input.toy && state.hungryCueSec <= 0 && !state.perchedOnOrb) {
        state.hungryCueSec = HUNGRY_CUE_GAP_SEC;
        if (input.cursor) state.facing = input.cursor.x >= state.x ? 1 : -1;
        state.nextSitAction = 'look_around';
        state.mode = 'sit_down';
        state.modeTimer = 0;
        state.oneShotRemaining = CLIP_DURATIONS_SEC.sit_down;
        state.stretchPlaying = false;
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }
      // Now and then she goes and sits in a bed for a bit.
      if (input.beds && input.beds.length > 0 && state.bedVisitCooldownSec <= 0 && nextRng(state) < BED_SIT_CHANCE) {
        const bed = pickBed(state, input, areas);
        if (bed) {
          state.goal = { kind: 'bed', x: bed.x, y: bed.y, windowId: null, elapsed: 0, bedId: bed.id, purpose: 'sit' };
          state.modeTimer = 0;
          state.stretchPlaying = false;
          return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
        }
      }
      if (input.props?.length && beginPropVisit(state, input, dims, areas)) return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      const perchEdge =
        state.perchedWindowId !== null || state.perchedOnOrb
          ? isNearPerchEnd(state.x, surface, dims)
          : { near: false, side: 1 as const };
      if (perchEdge.near && state.peekCooldownSec <= 0 && nextRng(state) < 0.35) {
        state.facing = perchEdge.side;
        state.mode = 'peek_down';
        state.modeTimer = 0;
        state.stateDuration = rngRange(state, CLIP_DURATIONS_SEC.peek_down, CLIP_DURATIONS_SEC.peek_down * 1.65);
        return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
      }

      // N1: low on energy she keeps to calm choices, like Quiet mode.
      const quiet = input.settings.quiet || (needsOn && state.energy < LOW_ENERGY);
      const varietyReady = state.idleVarietyCooldownSec <= 0;
      const walkThreshold = quiet ? 0.18 : 0.45;
      const varietyThreshold = walkThreshold + (varietyReady ? (quiet ? 0.54 : 0.35) : 0);
      const sitThreshold = varietyThreshold + (quiet ? 0.18 : 0.10);
      const roll = nextRng(state);

      if (roll < walkThreshold) {
        if (state.perchedWindowId !== null) {
          if (!quiet && state.perchCooldownSec <= 0 && nextRng(state) < 0.30) {
            state.ignoreFallWindowId = state.perchedWindowId;
            state.perchedWindowId = null;
            state.perchCooldownSec = rngRange(state, 12, 22);
            enterFall(state, input, areas, dims);
            return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
          }
          const leftEnd = surface.x1 + dims.edgeMargin;
          const rightEnd = surface.x2 - dims.edgeMargin;
          const span = Math.max(40, rightEnd - leftEnd);
          const edgeRoll = nextRng(state);
          const target =
            edgeRoll < 0.18
              ? leftEnd
              : edgeRoll < 0.36
                ? rightEnd
                : leftEnd + nextRng(state) * span;
          state.walkTargetX = chooseAmbientX(target, leftEnd, rightEnd, surface.y, dims, input.others ?? []);
          state.walkTargetY = null;
          state.mode = 'perch_walk';
        } else {
          const reachable = Array.from(reachableMonitorsFrom(currWa, areas, dims.maxJumpHeight).keys());
          const others = reachable.filter((m) => m !== currWa);
          const destWa =
            others.length > 0 && nextRng(state) < 0.35
              ? others[Math.floor(nextRng(state) * others.length)]
              : currWa;
          const destMargin = effectiveGroundMargin(destWa, dims);
          const span = Math.max(20, destWa.w - destMargin * 2);
          const target = destWa.x + destMargin + nextRng(state) * span;
          state.walkTargetY = destWa.y + destWa.h;
          state.walkTargetX = chooseAmbientX(target, destWa.x + destMargin, destWa.x + destWa.w - destMargin, state.walkTargetY, dims, input.others ?? []);
          state.mode = 'ground_walk';
        }
        state.modeTimer = 0;
      } else if (roll < varietyThreshold) {
        const pick = nextRng(state);
        state.nextSitAction = pick < 0.38 ? 'look_around' : pick < 0.72 ? 'groom' : 'scratch_ear';
        state.mode = 'sit_down';
        state.modeTimer = 0;
        state.oneShotRemaining = CLIP_DURATIONS_SEC.sit_down;
        state.stretchPlaying = false;
      } else if (roll < sitThreshold) {
        state.mode = state.perchedWindowId !== null ? 'perch_sit' : 'sit';
        state.stretchPlaying = !quiet && state.perchedWindowId === null && nextRng(state) < 0.55;
        state.modeTimer = 0;
        state.stateDuration = rngRange(state, quiet ? 4.0 : 3.0, quiet ? 8.0 : 6.5);
      } else {
        state.modeTimer = 0;
        state.stateDuration = rngRange(state, 3.0, 6.0);
      }
    }
  }

  return { state, output: buildOutput(state, fxList ?? EMPTY_FX, dims) };
}

/** N1: whether she leaves the food that is out (Needs on, full, not already eating). */
export function petIgnoresFood(state: Pick<PetBrainState, 'mode' | 'fullness' | 'foodDeclined'>, input: Pick<PetBrainInput, 'toy' | 'settings'>): boolean {
  if (input.toy?.kind !== 'treat' || !needsEnabled(input.settings) || state.mode === 'eat') return false;
  return state.foodDeclined ? state.fullness >= HUNGRY : state.fullness >= FULL;
}

/** Stable id-derived seed for additional actors; the first actor retains the historic seed. */
export function petSeed(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return hash | 0;
}

function peerTargetOffset(input: PetBrainInput, dims: CatDimensions, targetX = input.cursor?.x, targetY = input.cursor?.y): number {
  if (!input.others?.length) return 0;
  const index = Math.max(0, input.settings.pets.findIndex((pet) => pet.id === input.petId));
  if (index === 0 || targetX === undefined || targetY === undefined) return 0;
  const area = nearestWorkArea(targetX, targetY, normalizedWorkAreas(input.workAreas));
  const margin = effectiveGroundMargin(area, dims);
  const left = area.x + margin;
  const right = area.x + area.w - margin;
  const anchor = clamp(targetX, left, right);
  const spacing = Math.min(dims.hitW + 100, (right - left) / Math.max(1, input.settings.pets.length - 1));
  const slots = [anchor];
  // Near an edge, skip unavailable slots instead of clamping several pets onto
  // the same pixel. List order still gives every pet a stable target slot.
  for (let step = 1; slots.length <= index && step <= input.settings.pets.length; step++) {
    for (const side of [1, -1]) {
      const x = anchor + side * step * spacing;
      if (x >= left && x <= right) slots.push(x);
    }
  }
  return (slots[index] ?? anchor) - targetX;
}

/**
 * Shared resources are resolved solely from immutable previous-frame snapshots.
 * The independent state machine remains the single-pet path (including RNG calls).
 */
export function stepPetBrain(prevState: PetBrainState, input: PetBrainInput, dtSeconds: number) {
  return withShakeCallSignal(prevState, stepPetBrainCore(prevState, input, dtSeconds));
}

/**
 * Adds the call-cursor badge signal. Only a goal tagged `source: 'shake'` counts, so the Rest-overflow 'call'
 * goals never show the badge. Being picked up (or hidden) ends the call for the badge by dropping the tag; the
 * goal and her walk are untouched, so every other output and the golden traces stay the same.
 */
function withShakeCallSignal(
  prevState: PetBrainState,
  result: { state: PetBrainState; output: PetBrainOutput },
): { state: PetBrainState; output: PetBrainOutput } {
  let { state } = result;
  const event = state.shakeCallEvent;
  if (state.goal?.source === 'shake' && (state.mode === 'held' || state.mode === 'hidden')) {
    const { source: _dropped, ...untagged } = state.goal;
    state = { ...state, goal: untagged };
  }
  const was = prevState.goal?.source === 'shake' || event === 'start';
  let signal: PetShakeCallSignal | undefined;
  if (state.goal?.source === 'shake') signal = event === 'start' ? 'start' : 'answering';
  else if (event === 'arrived') signal = 'arrived';
  else if (was) signal = 'cancelled';
  if (!signal) return state === result.state ? result : { state, output: result.output };
  return { state, output: { ...result.output, shakeCall: signal } };
}

function stepPetBrainCore(prevState: PetBrainState, input: PetBrainInput, dtSeconds: number): { state: PetBrainState; output: PetBrainOutput } {
  // N1: full, she leaves food that is put out (and comes back for it once hungry). Hidden before every
  // reader of `toy` (wake-up, beds, sit variety, nap timer, the food lease).
  if (input.toy && petIgnoresFood(prevState, input)) input = { ...input, toy: null, foodLeft: true };
  if (input.props?.length && input.others?.length) {
    const selfId = input.petId ?? input.settings.pets[0].id;
    const all = [{ id: selfId, x: prevState.x, y: prevState.y, mode: prevState.mode, propId: prevState.propVisit?.id ?? prevState.socialPropId ?? prevState.inBedId ?? prevState.hopTargetBedId }, ...input.others];
    const order = input.settings.pets.map((p) => p.id);
    const availablePets = all.filter((p) => !p.propId && ['ground_idle', 'sit', 'perch_sit'].includes(p.mode));
    availablePets.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    const emptyProps = availablePets.length < 2 ? [] : input.props.filter((prop) =>
      !(isBoxPropId(prop.id) && prop.boxClosed) && !all.some((pet) => pet.propId === prop.id));
    const ambientAssignments = emptyProps.length > 1 ? distributeEmptyProps(emptyProps, availablePets) : null;
    const props = input.props.filter((prop) => {
      // Pets already playing keep their lease (a pet dropped onto a shared mushroom or tunnel must not lose
      // its session to the pet-order sort and fall through). New visitors join up to the item's join limit:
      // the tunnel takes every pet, one newcomer per frame so the next one sees the first and uses the other end
      // (none while a social game runs in it); the mushroom and others keep one visitor.
      const keep = propLeaseCapacity(prop, input);
      const occupantsAll = all.filter((p) => p.propId === prop.id);
      const join = prop.behaviour === 'tunnel' ? (occupantsAll.some((p) => p.mode === 'social') ? 0 : Math.min(keep, occupantsAll.length + 1)) : prop.behaviour === 'pose' ? 2 : 1;
      if (input.playProp && input.playProp.id === prop.id && (!input.playProp.petId || input.playProp.petId === selfId)) {
        const occupants = occupantsAll.filter((p) => p.id !== selfId);
        return occupantsAll.length > occupants.length || occupants.length < join;
      }
      const assigned = ambientAssignments?.get(prop.id);
      if (assigned) return assigned === selfId;
      const occupants = occupantsAll.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      const mine = occupants.findIndex((p) => p.id === selfId);
      if (mine >= 0) return mine < Math.max(keep, join);
      const free = all.filter((p) => !p.propId).sort((a, b) => Math.hypot(a.x - prop.x, a.y - prop.y) - Math.hypot(b.x - prop.x, b.y - prop.y) || order.indexOf(a.id) - order.indexOf(b.id));
      return occupants.length + free.findIndex((p) => p.id === selfId) < join;
    });
    input = { ...input, props, allProps: input.props };
  }
  const peers = input.others;
  if (!peers?.length) return stepIndependentPetBrain(prevState, input, dtSeconds);
  const dims = getCatDimensions(input.catScale ?? input.settings.scale, input.kind ?? input.settings.pets[0].kind);
  const order = input.settings.pets.map((pet) => pet.id);
  const selfId = input.petId ?? order[0];
  const index = Math.max(0, order.indexOf(selfId));
  const reserved = (p: PetPeerSnapshot) => p.bedId;
  let beds = input.beds;
  if (beds?.length) {
    // Keep existing leases, then assign unclaimed beds in settings order. This
    // also prevents simultaneous first-frame Rest requests claiming one bed.
    const claimed = new Map<string, string>();
    for (const id of order) {
      const bedId = id === selfId
        ? prevState.inBedId ?? prevState.hopTargetBedId ?? (prevState.goal?.kind === 'bed' ? prevState.goal.bedId : null)
        : peers.find((p) => p.id === id)?.bedId;
      if (bedId && !claimed.has(bedId)) claimed.set(bedId, id);
    }
    const own = Array.from(claimed).find(([, id]) => id === selfId)?.[0];
    if (!own) {
      for (const id of order) {
        if (Array.from(claimed.values()).includes(id)) continue;
        const position = id === selfId ? prevState : peers.find((p) => p.id === id);
        if (!position) continue;
        const free = beds.filter((b) => !claimed.has(b.id)).sort((a, b) =>
          Math.hypot(a.x - position.x, a.y - position.y) - Math.hypot(b.x - position.x, b.y - position.y))[0];
        if (free) claimed.set(free.id, id);
      }
    }
    const orderedBed = input.playProp?.ownerOrder === 'bed' && input.playProp.petId === selfId &&
      (prevState.playPropNonce !== input.playProp.nonce ||
        (prevState.ownerOrderAcceptedNonce === input.playProp.nonce && prevState.goal?.bedId === input.playProp.id))
      ? input.playProp.id : null;
    beds = beds.filter((b) => !peers.some((p) => reserved(p) === b.id) && (b.id === orderedBed || claimed.get(b.id) === selfId || prevState.mode === 'held'));
  }
  const orbOwner = peers.find((p) => p.mode === 'orb_attend' || p.mode === 'orb_nap');
  const selfOrb = prevState.mode === 'orb_attend' || prevState.mode === 'orb_nap' || prevState.perchedOnOrb || prevState.hopTargetOrb;
  const orbAllowed = selfOrb ? !orbOwner || index < order.indexOf(orbOwner.id) : !orbOwner && index === 0;
  let state = prevState;
  if (state.goal?.kind === 'bed' && !beds?.some((b) => b.id === state.goal?.bedId)) state = { ...state, goal: null };
  const adjusted: PetBrainInput = {
    ...input, beds, ...(input.beds ? { allBeds: input.beds } : {}),
    orb: orbAllowed ? input.orb : null,
    cursor: input.cursor,
  };
  // Non-owners watch the real toy and leave the approach lane clear. Once a
  // lease exists it stays with that pet until the parent releases it.
  if (input.toy) {
    // N1: food goes to a hungry pet first (Needs on); otherwise, and for toys, the nearest pet.
    const hungerFirst = input.toy.kind === 'treat' && needsEnabled(input.settings);
    const rank = (pet: { hungry?: boolean }) => hungerFirst && pet.hungry ? 0 : 1;
    const candidates = [{ id: selfId, x: state.x, y: state.y, mode: state.mode, hungry: state.fullness < HUNGRY }, ...peers]
      .filter((pet) => pet.mode !== 'held' && pet.mode !== 'hidden' && !('ignoresFood' in pet && pet.ignoresFood))
      .sort((a, b) => rank(a) - rank(b) || Math.hypot(a.x - input.toy!.x, a.y - input.toy!.y) - Math.hypot(b.x - input.toy!.x, b.y - input.toy!.y) || order.indexOf(a.id) - order.indexOf(b.id));
    const owner = input.toyOwnerId ?? candidates[0]?.id ?? selfId;
    adjusted.toyOwnerId = owner;
  }

  // Rest overflow naps beside the shared bed instead of occupying its center.
  if (input.settings.rested && !beds?.length && input.beds?.length && state.inBedId === null &&
    !['held', 'fall', 'hop_up', 'sleep', 'lie_down', 'nap'].includes(state.mode)) {
    const bed = input.beds[0];
    const areas = normalizedWorkAreas(input.workAreas);
    const wa = nearestWorkArea(bed.x, bed.y, areas);
    const side = index % 2 ? 1 : -1;
    const x = clamp(bed.x + side * (bed.halfW + dims.hitW * Math.ceil((index + 1) / 2)), wa.x + dims.hitHalfW, wa.x + wa.w - dims.hitHalfW);
    state = { ...state, goal: { kind: 'call', x, y: bed.y, windowId: null, elapsed: 0 } };
    adjusted.settings = { ...adjusted.settings, rested: false };
    if (Math.abs(state.x - x) < 8 && Math.abs(state.y - bed.y) < 4) {
      state = { ...state, goal: null };
      adjusted.settings = { ...adjusted.settings, rested: true };
    }
  }
  return stepIndependentPetBrain(state, adjusted, dtSeconds);
}
