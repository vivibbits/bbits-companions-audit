/**
 * N1: energy and fullness for the desk pets. Pure and deterministic: time comes in as dt (brain) or as an
 * elapsed gap computed by the layer (restore). Nothing bad ever happens: needs only steer what she chooses.
 */
import type { DeskPetSettings, PetNeedsSnapshot } from './settings';

export interface PetNeeds { energy: number; fullness: number }

/** Below this she yawns/stretches and goes to sleep (in a bed if one is out). */
export const LOW_ENERGY = 0.25;
/** Asleep below this, she sleeps through toys and the cursor (a tap or a call still wakes her). */
export const DEEP_SLEEP_ENERGY = 0.4;
/** With Needs on, the 3-minute boredom nap only happens below this (she is a little tired). */
export const NAP_ENERGY = 0.75;
/** A low-energy sleep lasts at least until this much energy is back (the 120 s idle-nap cap is lifted). */
export const WAKE_ENERGY = 0.85;
/** Below this she is hungry: she shows a small cue when there is no food, and goes for food she left. */
export const HUNGRY = 0.35;
/** At or above this she is full and leaves food that is put out (she comes back for it when hungry). */
export const FULL = 0.9;
/** After any wake-up she stays up this long before low energy may put her to sleep again (no wake/sleep loop). */
export const MIN_AWAKE_SEC = 40;
/** Seconds between hungry cues when there is no food. */
export const HUNGRY_CUE_GAP_SEC = 120;
/** A new pet (or one with nothing saved) starts a little drowsy and a little peckish: her first nap and first treat are welcome. */
export const INITIAL_NEEDS: Readonly<PetNeeds> = Object.freeze({ energy: 0.7, fullness: 0.7 });

const MIN = 60;
/** Energy per second, by activity. Sleep refills ~0.75 in 6 min; play drains 1 -> 0.25 in ~11 min. */
export const ENERGY_RATES = Object.freeze({
  sleep: 1 / (8 * MIN),
  active: -1 / (15 * MIN),
  walk: -1 / (40 * MIN),
  idle: -1 / (75 * MIN),
});
/** Fullness per second: empty in ~50 min at rest, a little faster when busy, slower asleep. */
export const FULLNESS_RATES = Object.freeze({
  base: -1 / (50 * MIN),
  activeFactor: 1.4,
  sleepFactor: 0.5,
});
/** Offline: at most this much of a gap counts (8 h), and fullness never falls below the floor while away. */
export const OFFLINE_GAP_CAP_SEC = 8 * 60 * MIN;
export const OFFLINE_FULLNESS_FLOOR = 0.3;

/** Needs default ON; `needs: false` freezes them and restores the exact pre-N1 behaviour. */
export function needsEnabled(settings: Pick<DeskPetSettings, 'needs'>): boolean {
  return settings.needs !== false;
}

export type NeedsActivity = 'sleep' | 'active' | 'walk' | 'idle';

const SLEEP_MODES = new Set(['sleep', 'nap', 'orb_nap', 'lie_down']);
const ACTIVE_MODES = new Set(['chase', 'pounce', 'swat', 'crouch', 'social', 'held', 'celebrate', 'hop_up', 'fall', 'land', 'prop', 'run_stop', 'eat', 'petted']);
const WALK_MODES = new Set(['ground_walk', 'perch_walk', 'go_to', 'orb_attend']);

/** Which drain applies to a brain mode. Running (any travel at a run) counts as active. */
export function activityForMode(mode: string, gait?: string): NeedsActivity {
  if (SLEEP_MODES.has(mode)) return 'sleep';
  if (ACTIVE_MODES.has(mode)) return 'active';
  if (WALK_MODES.has(mode)) return gait === 'run' ? 'active' : 'walk';
  return 'idle';
}

export function clamp01(v: number): number {
  return !Number.isFinite(v) ? 0 : v < 0 ? 0 : v > 1 ? 1 : v;
}

/** One brain tick of needs. */
export function stepNeeds(needs: PetNeeds, activity: NeedsActivity, dt: number): PetNeeds {
  const energy = clamp01(needs.energy + ENERGY_RATES[activity] * dt);
  const factor = activity === 'sleep' ? FULLNESS_RATES.sleepFactor : activity === 'active' ? FULLNESS_RATES.activeFactor : 1;
  const fullness = clamp01(needs.fullness + FULLNESS_RATES.base * factor * dt);
  return { energy, fullness };
}

/**
 * Time away (app closed): it counts as rest. Energy recovers at the sleep rate; fullness drains at the resting
 * rate but stops at OFFLINE_FULLNESS_FLOOR (if she was already lower, she stays where she was). The gap is
 * capped at OFFLINE_GAP_CAP_SEC; negative/garbage gaps (clock changes) count as zero.
 */
export function applyOfflineGap(needs: PetNeeds, gapSec: number): PetNeeds {
  const gap = Number.isFinite(gapSec) && gapSec > 0 ? Math.min(gapSec, OFFLINE_GAP_CAP_SEC) : 0;
  const energy = clamp01(needs.energy + ENERGY_RATES.sleep * gap);
  const drained = needs.fullness + FULLNESS_RATES.base * FULLNESS_RATES.sleepFactor * gap;
  const fullness = clamp01(needs.fullness <= OFFLINE_FULLNESS_FLOOR ? needs.fullness : Math.max(OFFLINE_FULLNESS_FLOOR, drained));
  return { energy, fullness };
}

/** The layer's restore step: saved snapshot plus the capped offline gap, or the initial needs. */
export function restoreNeeds(saved: PetNeedsSnapshot | undefined, nowMs: number): PetNeeds {
  if (!saved) return { ...INITIAL_NEEDS };
  return applyOfflineGap({ energy: saved.energy, fullness: saved.fullness }, (nowMs - saved.atMs) / 1000);
}

/** A hungry pet near one who just finished a food gets a share (half its fullness): they take turns, nobody misses out. */
export const SHARE_RADIUS_PX = 320;
export function foodShare(fullness: number): number { return fullness / 2; }
export function shareTargets(
  eater: { id: string; x: number; y: number },
  peers: readonly { id: string; x: number; y: number; fullness: number; asleep?: boolean }[],
  scale: number,
): string[] {
  return peers
    .filter((p) => p.id !== eater.id && !p.asleep && p.fullness < HUNGRY && Math.hypot(p.x - eater.x, p.y - eater.y) <= SHARE_RADIUS_PX * scale)
    .map((p) => p.id);
}
