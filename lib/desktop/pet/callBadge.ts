import type { PetShakeCallSignal } from './petBrain';

/**
 * Call-cursor badge lifecycle, driven by the brain's `output.shakeCall` per pet (pure; the layer draws it).
 *
 * - Any pet's 'start' shows the badge (a repeat 'start' while shown only restarts the 12 s cap).
 * - Each 'arrived' floats a few hearts from the badge.
 * - When the last pet it is waiting for is done, the badge leaves: it pops away if that last call
 *   arrived, and fades out quietly if it was cancelled.
 * - It never stays longer than CALL_BADGE_MAX_MS; after that only a fresh 'start' brings it back.
 * - Signals from pets it never saw start (for example a shake and a pickup in the same frame) are ignored.
 */
export const CALL_BADGE_MAX_MS = 12000;
export const CALL_BADGE_HEARTS_PER_ARRIVAL = 3;

export interface CallBadgeState {
  visible: boolean;
  shownAtMs: number;
  /** Pets whose call the badge is waiting on. */
  waiting: readonly string[];
}

export interface CallBadgeEvent {
  petId: string;
  signal: PetShakeCallSignal;
}

export interface CallBadgeActions {
  /** The badge just appeared (pop-in with a sparkle). */
  show: boolean;
  /** Hearts to float from the badge this frame. */
  hearts: number;
  /** The badge leaves this frame: 'pop' (with hearts) or a quiet 'fade'. */
  exit: 'pop' | 'fade' | null;
}

export const INITIAL_CALL_BADGE: CallBadgeState = Object.freeze({ visible: false, shownAtMs: 0, waiting: Object.freeze([]) as readonly string[] });

export function stepCallBadge(
  prev: CallBadgeState,
  events: readonly CallBadgeEvent[],
  livePetIds: readonly string[],
  nowMs: number,
): { state: CallBadgeState; actions: CallBadgeActions } {
  let { visible, shownAtMs } = prev;
  const waiting = new Set(prev.waiting.filter((id) => livePetIds.includes(id)));
  const removedPet = waiting.size < prev.waiting.length;
  const actions: CallBadgeActions = { show: false, hearts: 0, exit: null };
  let lastEnd: 'arrived' | 'cancelled' | null = removedPet ? 'cancelled' : null;
  for (const { petId, signal } of events) {
    if (signal === 'start') {
      waiting.add(petId);
      if (!visible) actions.show = true;
      visible = true;
      shownAtMs = nowMs;
    } else if (signal === 'arrived' && waiting.delete(petId)) {
      if (visible) actions.hearts += CALL_BADGE_HEARTS_PER_ARRIVAL;
      lastEnd = 'arrived';
    } else if (signal === 'cancelled' && waiting.delete(petId)) {
      lastEnd = 'cancelled';
    }
  }
  if (visible && waiting.size === 0) {
    actions.exit = lastEnd === 'arrived' ? 'pop' : 'fade';
    visible = false;
  } else if (visible && nowMs - shownAtMs >= CALL_BADGE_MAX_MS) {
    actions.exit = 'fade';
    visible = false;
    waiting.clear();
  } else if (!visible) {
    waiting.clear();
  }
  return { state: { visible, shownAtMs, waiting: Array.from(waiting) }, actions };
}
