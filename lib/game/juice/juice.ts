import { runHitstop } from './hitstop';
import { burst } from './particles';
import { playTier } from './sfx';
import { flavorFor, pickMoment, playMoment } from './theme';
import {
  DECAY_AFTER_HITS,
  DECAY_WINDOW_MS,
  SHAKE_HOST_ID,
  SHAKE_VAR,
  TIER_PROFILES,
  type JuiceClass,
  type JuiceHitOptions,
  type JuiceOrigin,
  type JuiceTier,
} from './types';

interface RepeatState {
  timestamps: number[];
}

const IMPACT_FALLBACK_MS = 1600;
const MAX_TRACKED_REPEATS = DECAY_AFTER_HITS + 2;
const POPUP_DURATION_MS = 680;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const repeatState: Record<JuiceTier, RepeatState> = {
  rest: { timestamps: [] },
  tick: { timestamps: [] },
  strike: { timestamps: [] },
  break: { timestamps: [] },
  drop: { timestamps: [] },
};
const activeClassCleanup = new WeakMap<HTMLElement, () => void>();

let activeShake: Animation | null = null;

function hasReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function ensureShakeHost(): HTMLElement | null {
  if (typeof document === 'undefined' || document.body === null) {
    return null;
  }

  const existing = document.getElementById(SHAKE_HOST_ID);
  if (existing instanceof HTMLElement) {
    return existing;
  }

  const host = document.createElement('div');
  host.id = SHAKE_HOST_ID;

  const nextRoot = document.getElementById('__next');
  if (nextRoot?.parentNode !== null && nextRoot?.parentNode !== undefined) {
    nextRoot.parentNode.insertBefore(host, nextRoot);
    host.appendChild(nextRoot);
  } else {
    document.body.appendChild(host);
  }
  return host;
}

function applyClasses(
  element: HTMLElement,
  classes: readonly JuiceClass[],
  fallbackMs = IMPACT_FALLBACK_MS,
): void {
  activeClassCleanup.get(element)?.();
  element.classList.add(...classes);

  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let cleaned = false;

  const cleanup = (): void => {
    if (cleaned) {
      return;
    }
    cleaned = true;
    element.classList.remove(...classes);
    element.removeEventListener('animationend', onAnimationEnd);
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
    }
    if (activeClassCleanup.get(element) === cleanup) {
      activeClassCleanup.delete(element);
    }
  };

  const onAnimationEnd = (event: AnimationEvent): void => {
    if (event.target === element) {
      cleanup();
    }
  };

  element.addEventListener('animationend', onAnimationEnd);
  fallbackTimer = setTimeout(cleanup, fallbackMs);
  activeClassCleanup.set(element, cleanup);
}

function shake(amplitudePx: number): void {
  if (amplitudePx <= 0) {
    return;
  }

  const host = ensureShakeHost();
  if (host === null) {
    return;
  }

  host.style.setProperty(SHAKE_VAR, `${amplitudePx.toFixed(2)}px`);
  if (typeof host.animate !== 'function') {
    return;
  }

  activeShake?.cancel();
  const animation = host.animate(
    [
      { transform: 'translate3d(0, 0, 0)' },
      {
        transform: `translate3d(var(${SHAKE_VAR}), calc(-1 * var(${SHAKE_VAR})), 0)`,
      },
      {
        transform: `translate3d(calc(-1 * var(${SHAKE_VAR})), calc(var(${SHAKE_VAR}) / 2), 0)`,
      },
      {
        transform: `translate3d(calc(var(${SHAKE_VAR}) / 2), calc(-1 * var(${SHAKE_VAR}) / 2), 0)`,
      },
      { transform: 'translate3d(0, 0, 0)' },
    ],
    { duration: 180, easing: 'linear' },
  );
  activeShake = animation;

  void animation.finished
    .then(() => {
      if (activeShake === animation) {
        host.style.removeProperty(SHAKE_VAR);
        activeShake = null;
      }
    })
    .catch(() => {
      // A newer hit cancels this animation and owns the shared shake state.
    });
}

function resolveOrigin(
  element: HTMLElement | null | undefined,
  supplied: JuiceOrigin | undefined,
): JuiceOrigin {
  if (supplied !== undefined) {
    return supplied;
  }
  if (element !== null && element !== undefined) {
    const bounds = element.getBoundingClientRect();
    return {
      x: bounds.left + bounds.width / 2,
      y: bounds.top + bounds.height / 2,
    };
  }
  return {
    x: typeof window === 'undefined' ? 0 : window.innerWidth / 2,
    y: typeof window === 'undefined' ? 0 : window.innerHeight / 2,
  };
}

function showPopup(text: string, origin: JuiceOrigin): void {
  if (typeof document === 'undefined' || document.body === null) {
    return;
  }

  const popup = document.createElement('span');
  popup.textContent = text;
  popup.setAttribute('aria-hidden', 'true');
  popup.dataset.juicePopup = '';
  popup.className = 'juice-popup';
  popup.style.cssText =
    'position:absolute;inset:0 auto auto 0;pointer-events:none;z-index:2147483647;';
  document.body.appendChild(popup);

  const pageX =
    origin.x + (typeof window === 'undefined' ? 0 : window.scrollX);
  const pageY =
    origin.y + (typeof window === 'undefined' ? 0 : window.scrollY);
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let removed = false;

  const remove = (): void => {
    if (removed) {
      return;
    }
    removed = true;
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
    }
    popup.remove();
  };

  popup.addEventListener('animationend', remove, { once: true });

  if (typeof popup.animate === 'function') {
    const animation = popup.animate(
      [
        {
          opacity: 0,
          transform: `translate3d(${pageX}px, ${pageY}px, 0) translate(-50%, -50%) scale(0.68)`,
        },
        {
          opacity: 1,
          transform: `translate3d(${pageX}px, ${pageY - 24}px, 0) translate(-50%, -50%) scale(1.15)`,
          offset: 0.22,
        },
        {
          opacity: 1,
          transform: `translate3d(${pageX}px, ${pageY - 38}px, 0) translate(-50%, -50%) scale(1)`,
          offset: 0.65,
        },
        {
          opacity: 0,
          transform: `translate3d(${pageX}px, ${pageY - 62}px, 0) translate(-50%, -50%) scale(0.92)`,
        },
      ],
      {
        duration: POPUP_DURATION_MS,
        easing: 'cubic-bezier(0.16, 0.72, 0.3, 1)',
        fill: 'forwards',
      },
    );
    void animation.finished.then(remove).catch(remove);
  }

  fallbackTimer = setTimeout(remove, POPUP_DURATION_MS + 100);
}

function registerRepeat(tier: JuiceTier, now: number): number {
  const timestamps = repeatState[tier].timestamps;
  const cutoff = now - DECAY_WINDOW_MS;
  let expired = 0;

  while (expired < timestamps.length && timestamps[expired] < cutoff) {
    expired += 1;
  }
  if (expired > 0) {
    timestamps.splice(0, expired);
  }

  timestamps.push(now);
  if (timestamps.length > MAX_TRACKED_REPEATS) {
    timestamps.splice(0, timestamps.length - MAX_TRACKED_REPEATS);
  }
  return timestamps.length;
}

export function repeatDecayScale(hitCount: number): number {
  if (!Number.isFinite(hitCount) || hitCount < DECAY_AFTER_HITS) {
    return 1;
  }

  const decayedHits = Math.floor(hitCount) - DECAY_AFTER_HITS + 1;
  return Math.max(0, 1 - decayedHits / DECAY_AFTER_HITS);
}

function hit(options: JuiceHitOptions): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }

  const profile = TIER_PROFILES[options.tier];
  const repeatCount = registerRepeat(options.tier, Date.now());
  const decayScale = repeatDecayScale(repeatCount);
  const reducedMotion = hasReducedMotion();
  const particleCount = Math.round(profile.particles * decayScale);
  const shakePx = profile.shakePx * decayScale;

  if (!reducedMotion && profile.hitstopMs > 0) {
    runHitstop(profile.hitstopMs);
  }

  if (options.el !== null && options.el !== undefined) {
    // `rest` is an exhale, not an impact. A white flash across the whole app
    // when the user says "enough for today" reads as an alarm — the exact
    // opposite of the T-1 intent in docs/GAME-FEEL-SPEC.md §3.1.
    const classes: JuiceClass[] =
      options.tier === 'rest'
        ? [profile.impactClass]
        : [profile.impactClass, 'juice-flash'];
    applyClasses(options.el, classes);
  }

  if (!reducedMotion && shakePx > 0) {
    shake(shakePx);
  }

  let origin: JuiceOrigin | null = null;
  if ((!reducedMotion && particleCount > 0) || options.popup !== undefined) {
    origin = resolveOrigin(options.el, options.origin);
  }

  const flavor = flavorFor();
  const moment = decayScale > 0 ? pickMoment(flavor, options.tier) : null;
  if (moment !== null && origin === null) {
    origin = resolveOrigin(options.el, options.origin);
  }
  if (!reducedMotion && particleCount > 0 && origin !== null) {
    const palette = options.colors ?? (moment?.rare ? flavor.rarePalette : flavor.palette);
    burst(origin, moment?.rare ? Math.round(particleCount * 1.6) : particleCount, options.tier, palette, flavor.shapes);
  }
  if (!reducedMotion && moment !== null && origin !== null) {
    playMoment(moment, origin);
  }
  if (options.popup !== undefined && origin !== null) {
    showPopup(options.popup, origin);
  }
  if (!options.silent) {
    playTier(options.tier, moment?.rare ?? false);
  }
}

function rest(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }
  hit({ tier: 'rest', el: ensureShakeHost() });
}

function drop(trophyId?: string): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }
  const trophy =
    trophyId === undefined ? null : document.getElementById(trophyId);
  hit({ tier: 'drop', el: trophy ?? ensureShakeHost() });
}

function press(element?: HTMLElement | null): void {
  if (
    typeof document === 'undefined' ||
    typeof window === 'undefined' ||
    element === null ||
    element === undefined
  ) {
    return;
  }
  applyClasses(element, ['juice-press'], 300);
}

/**
 * Audio only, no hitstop/shake/flash/particles — safe for widgets (DeskOrb)
 * where `hit`'s document-wide hitstop can freeze an in-flight animation.
 */
function sound(tier: JuiceTier): void {
  if (typeof window === 'undefined') {
    return;
  }
  playTier(tier);
}

export const juice = {
  hit,
  rest,
  drop,
  press,
  sound,
};
