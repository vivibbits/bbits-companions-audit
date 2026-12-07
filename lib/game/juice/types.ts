/**
 * Juice contract — the shared truth for the game-feel layer.
 *
 * See docs/GAME-FEEL-SPEC.md. Everything in here is consumed by BOTH the
 * runtime (lib/game/juice/*.ts) and the stylesheet (styles/juice.css), so the
 * class names below are load-bearing: changing one without the other silently
 * kills the effect.
 */

/**
 * Effect tiers, budgeted to match the reward scarcity tiers in
 * docs/GAMIFICATION-DESIGN.md §3. Bigger tier = rarer trigger = more juice.
 * Juicing a cheap action teaches users to farm the cheap action.
 */
export type JuiceTier =
  /** T-1. "Enough for today" — a warm exhale, not a fanfare. Never a failure sound. */
  | 'rest'
  /** T0. Tiny-step checkbox. Hitstop + flash + punch only. No shake, no particles. */
  | 'tick'
  /** T1. Objective done. The repeated action — this is the one that must feel great. */
  | 'strike'
  /** T2. Quest complete. Screen shake, vignette flash, sweep. */
  | 'break'
  /** T3. Proof-event / milestone. The loot drop. Gated behind reality, so unfarmable. */
  | 'drop';

/** Screen-space point an effect radiates from (particle origin). */
export interface JuiceOrigin {
  x: number;
  y: number;
}

export interface JuiceHitOptions {
  tier: JuiceTier;
  /** Element receiving the local punch/flash/slam. Omit for screen-only tiers. */
  el?: HTMLElement | null;
  /** Particle burst origin in viewport px. Defaults to the centre of `el`. */
  origin?: JuiceOrigin;
  /** Floating numeral, e.g. "+1". Omit for none. */
  popup?: string;
  /** Force-disable audio for this one hit (visual still fires). */
  silent?: boolean;
  /** Optional custom palette of hex colors for particles in this burst. */
  colors?: readonly string[];
}

/** Per-tier tuning. Durations in ms, amplitudes in px. */
export interface TierProfile {
  /** Global freeze at the moment of impact. THE core technique — see spec §2. */
  hitstopMs: number;
  /** Screen-shake amplitude. 0 disables. */
  shakePx: number;
  /** Particle count. 0 disables. */
  particles: number;
  /** Whether this tier advances the session pitch ramp. */
  ramps: boolean;
  /** Local element animation class applied for the impact frame. */
  impactClass: JuiceClass;
}

/**
 * Canonical tuning table. Runtime reads this; the stylesheet must define a
 * matching keyframe for every `impactClass`.
 *
 * `shakePx` is 0 everywhere on purpose. The shake translated a host element
 * wrapping the entire app, so every completion moved the whole page — fine as a
 * rare flourish, nauseating when ticking off a list of habits one after
 * another, which is exactly how Daily Care is used. The satisfaction now comes
 * from effects that stay on the control you pressed: the hitstop, the impact
 * class, and the particle burst at its origin. Nothing that moves the page can
 * accumulate across a run of taps.
 *
 * The shake machinery in juice.ts is intentionally left in place and simply
 * never asked for; a future tier that genuinely wants one can set a value here.
 */
export const TIER_PROFILES: Record<JuiceTier, TierProfile> = {
  rest:   { hitstopMs: 0,  shakePx: 0, particles: 0,  ramps: false, impactClass: 'juice-rest' },
  tick:   { hitstopMs: 60, shakePx: 0, particles: 0,  ramps: false, impactClass: 'juice-punch' },
  strike: { hitstopMs: 80, shakePx: 0, particles: 12, ramps: true,  impactClass: 'juice-slam' },
  break:  { hitstopMs: 90, shakePx: 0, particles: 28, ramps: false, impactClass: 'juice-sweep' },
  drop:   { hitstopMs: 150, shakePx: 0, particles: 40, ramps: false, impactClass: 'juice-drop' },
};

/**
 * Every class the stylesheet must define. The runtime only ever adds/removes
 * these — it never writes inline animation properties.
 */
export type JuiceClass =
  | 'juice-punch'   // scale 1 -> 1.12 -> 1, ~180ms
  | 'juice-flash'   // white overlay flash on the impact frame, ~90ms
  | 'juice-slam'    // punch + horizontal slam with overshoot settle, ~380ms
  | 'juice-sweep'   // full-width light sweep across the element, ~600ms
  | 'juice-drop'    // trophy landing: fall + squash + rarity beam, ~900ms
  | 'juice-rest'    // warm dim-and-settle, ~1200ms
  | 'juice-press';  // anticipation: scale 0.96 on pointerdown, ~80ms

/** Applied to <html> during hitstop. Pauses every running CSS animation. */
export const HITSTOP_ATTR = 'data-juice-hitstop';

/** Wrapper element id that receives screen shake. NEVER shake <body> — scroll jank. */
export const SHAKE_HOST_ID = 'juice-shake-host';

/** Canvas id for the single pooled particle overlay. */
export const PARTICLE_CANVAS_ID = 'juice-particles';

/** CSS custom property the shake amplitude is written to. */
export const SHAKE_VAR = '--juice-shake';

/** Session pitch ramp: semitones added per consecutive `ramps` hit, and the cap. */
export const PITCH_STEP_SEMITONES = 1;
export const PITCH_MAX_SEMITONES = 7;

/**
 * Repeat-decay window. Same tier fired this many times inside the window has its
 * shake/particles scaled toward zero — stops ten fast ticks from strobing.
 * The pitch ramp deliberately does NOT decay; that's the satisfying part.
 */
export const DECAY_WINDOW_MS = 4000;
export const DECAY_AFTER_HITS = 3;
