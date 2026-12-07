/**
 * Pure port of PetGestureClassifier, PetMood, and Little Vivi's touch zones
 * from `Assets/Scripts/Runtime/Valley/Pets/`.
 *
 * Coordinate convention: CSS pixels with Y growing downward.
 * Because Unity screen space has Y growing upward, upward lift detection
 * checks `-(y - downY) > 2 * |x - downX|`.
 */

export type PetZoneKind = 'none' | 'head' | 'nose' | 'chin' | 'back' | 'belly' | 'tail';

export type PetGesturePhase = 'down' | 'move' | 'up';

export type PetGestureKind =
  | 'tap'
  | 'strokeBegin'
  | 'stroke'
  | 'strokeEnd'
  | 'holdBegin'
  | 'holdMove'
  | 'holdEnd';

export interface PetGestureEvent {
  kind: PetGestureKind;
  zone: PetZoneKind;
  x: number;
  y: number;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  speedPxPerSec: number;
}

export interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const GESTURE_DEFAULTS = {
  pixelScale: 1,
  tapMaxSeconds: 0.28,
  moveThresholdPx: 14,
  holdDelaySeconds: 0.35,
  liftMaxSeconds: 0.30,
  allowHold: true,
} as const;

export const MOOD_CONSTANTS = {
  maxAffection: 100,
  affectionPerLevel: 10,
  maxStrokeAffectionPerMinute: 3.0,
  strokeAffectionPerSecond: 0.6,
  roughStrokeSpeedThreshold: 1600,
  ignoreAfterSwatSeconds: 1.5,
  tripleTapWindowSeconds: 2.0,
  tripleTapCount: 3,
} as const;

export interface ZonePreference {
  like: number;
  toleranceSeconds: number;
}

export const LITTLE_VIVI_ZONE_PREFS: Record<Exclude<PetZoneKind, 'none'>, ZonePreference> = {
  head: { like: 1.0, toleranceSeconds: 0 },
  nose: { like: 0.9, toleranceSeconds: 0 },
  chin: { like: 0.8, toleranceSeconds: 0 },
  back: { like: 0.6, toleranceSeconds: 0 },
  belly: { like: -0.3, toleranceSeconds: 1.5 },
  tail: { like: -0.6, toleranceSeconds: 0.8 },
};

/**
 * Classifies an on-screen pointer coordinate into a touch zone band of the
 * cat's interactive rect.
 */
export function zoneAtPoint(
  px: number,
  py: number,
  rect: RectBox,
  facing: -1 | 1,
): PetZoneKind {
  if (rect.w <= 0 || rect.h <= 0) return 'none';
  if (px < rect.x || px > rect.x + rect.w || py < rect.y || py > rect.y + rect.h) {
    return 'none';
  }
  const u = (px - rect.x) / rect.w;
  const v = (py - rect.y) / rect.h;
  const frontU = facing === 1 ? u : 1 - u;

  if (v < 0.38) {
    if (v >= 0.22 && frontU >= 0.58) return 'nose';
    return 'head';
  }
  if (v < 0.56) {
    return frontU >= 0.48 ? 'chin' : 'back';
  }
  if (frontU < 0.42) return 'back';
  if (v < 0.82) return 'belly';
  return 'back';
}

type ClassifierMode = 'none' | 'pending' | 'stroking' | 'holding';

function isLiftZone(zone: PetZoneKind): boolean {
  return zone === 'back' || zone === 'belly';
}

/**
 * Deterministic pointer-stream classifier producing Tap, Stroke, and Hold gestures.
 */
export class PetGestureClassifier {
  pixelScale: number = GESTURE_DEFAULTS.pixelScale;
  tapMaxSeconds: number = GESTURE_DEFAULTS.tapMaxSeconds;
  moveThresholdPx: number = GESTURE_DEFAULTS.moveThresholdPx;
  holdDelaySeconds: number = GESTURE_DEFAULTS.holdDelaySeconds;
  liftMaxSeconds: number = GESTURE_DEFAULTS.liftMaxSeconds;
  allowHold: boolean = GESTURE_DEFAULTS.allowHold;

  private mode: ClassifierMode = 'none';
  private downTime = 0;
  private downX = 0;
  private downY = 0;
  private lastX = 0;
  private lastY = 0;
  private lastTime = 0;
  private lastMoveTime = 0;
  private evalTime = 0;
  private downZone: PetZoneKind = 'none';
  private currentZone: PetZoneKind = 'none';
  private downOverPet = false;
  private smoothedVx = 0;
  private smoothedVy = 0;
  private velocitySamples = 0;

  get isActive(): boolean {
    return this.mode !== 'none';
  }
  get isStroking(): boolean {
    return this.mode === 'stroking';
  }
  get isHolding(): boolean {
    return this.mode === 'holding';
  }
  get holdProgress01(): number {
    if (!this.allowHold) return 0;
    if (this.mode === 'holding') return 1;
    if (this.mode !== 'pending') return 0;
    return Math.min(1, Math.max(0, (this.evalTime - this.downTime) / Math.max(1e-4, this.holdDelaySeconds)));
  }

  private get scaledThresholdPx(): number {
    return Math.max(1, this.moveThresholdPx * Math.max(0.25, this.pixelScale));
  }

  reset(): void {
    this.mode = 'none';
    this.downTime = 0;
    this.downX = 0;
    this.downY = 0;
    this.lastX = 0;
    this.lastY = 0;
    this.lastTime = 0;
    this.lastMoveTime = 0;
    this.evalTime = 0;
    this.downZone = 'none';
    this.currentZone = 'none';
    this.downOverPet = false;
    this.smoothedVx = 0;
    this.smoothedVy = 0;
    this.velocitySamples = 0;
  }

  feed(
    time: number,
    x: number,
    y: number,
    phase: PetGesturePhase,
    zoneUnderPointer: PetZoneKind,
    overPet: boolean,
  ): PetGestureEvent[] {
    const out: PetGestureEvent[] = [];
    if (phase === 'down') {
      this.handleDown(time, x, y, zoneUnderPointer, overPet, out);
    } else if (phase === 'move') {
      this.handleMove(time, x, y, zoneUnderPointer, out);
    } else {
      this.handleUp(time, x, y, zoneUnderPointer, out);
    }
    return out;
  }

  tick(time: number): PetGestureEvent[] {
    this.evalTime = time;
    if (
      this.mode === 'pending' &&
      this.allowHold &&
      this.downOverPet &&
      time - this.downTime >= this.holdDelaySeconds
    ) {
      this.mode = 'holding';
      return [
        {
          kind: 'holdBegin',
          zone: this.downZone,
          x: this.lastX,
          y: this.lastY,
          dx: 0,
          dy: 0,
          vx: 0,
          vy: 0,
          speedPxPerSec: 0,
        },
      ];
    }
    return [];
  }

  private handleDown(
    time: number,
    x: number,
    y: number,
    zone: PetZoneKind,
    overPet: boolean,
    out: PetGestureEvent[],
  ): void {
    if (this.mode !== 'none') {
      this.handleUp(time, this.lastX, this.lastY, this.currentZone, out);
    }
    this.downTime = time;
    this.downX = x;
    this.downY = y;
    this.lastX = x;
    this.lastY = y;
    this.lastTime = time;
    this.lastMoveTime = time;
    this.evalTime = time;
    this.downZone = zone;
    this.currentZone = zone;
    this.downOverPet = overPet;
    this.smoothedVx = 0;
    this.smoothedVy = 0;
    this.velocitySamples = 0;

    if (overPet) {
      this.mode = 'pending';
    }
  }

  private handleMove(
    time: number,
    x: number,
    y: number,
    zone: PetZoneKind,
    out: PetGestureEvent[],
  ): void {
    if (this.mode === 'none') return;
    this.evalTime = time;

    const dx = x - this.lastX;
    const dy = y - this.lastY;
    const dt = time - this.lastTime;
    const distDelta = Math.hypot(dx, dy);
    const speed = dt > 1e-4 ? distDelta / dt : 0;

    if (dt > 1e-4) {
      const ivx = dx / dt;
      const ivy = dy / dt;
      if (this.velocitySamples === 0) {
        this.smoothedVx = ivx;
        this.smoothedVy = ivy;
      } else {
        this.smoothedVx += (ivx - this.smoothedVx) * 0.55;
        this.smoothedVy += (ivy - this.smoothedVy) * 0.55;
      }
      this.velocitySamples++;
      this.lastMoveTime = time;
    }

    if (this.mode === 'pending') {
      const fromDownX = x - this.downX;
      const fromDownY = y - this.downY;
      const distFromDown = Math.hypot(fromDownX, fromDownY);

      if (distFromDown > this.scaledThresholdPx) {
        // CSS Y grows downward, so upward lift means negative `fromDownY`.
        const liftUpPx = -fromDownY;
        const isLift =
          this.allowHold &&
          isLiftZone(this.downZone) &&
          time - this.downTime <= this.liftMaxSeconds &&
          liftUpPx > 2 * Math.abs(fromDownX);

        if (isLift) {
          this.mode = 'holding';
          out.push({
            kind: 'holdBegin',
            zone: this.downZone,
            x,
            y,
            dx,
            dy,
            vx: this.smoothedVx,
            vy: this.smoothedVy,
            speedPxPerSec: speed,
          });
        } else {
          this.mode = 'stroking';
          this.currentZone = zone !== 'none' ? zone : this.downZone;
          out.push({
            kind: 'strokeBegin',
            zone: this.currentZone,
            x,
            y,
            dx: 0,
            dy: 0,
            vx: 0,
            vy: 0,
            speedPxPerSec: 0,
          });
          out.push({
            kind: 'stroke',
            zone: this.currentZone,
            x,
            y,
            dx,
            dy,
            vx: this.smoothedVx,
            vy: this.smoothedVy,
            speedPxPerSec: speed,
          });
        }
      } else if (this.allowHold && time - this.downTime >= this.holdDelaySeconds) {
        this.mode = 'holding';
        out.push({
          kind: 'holdBegin',
          zone: this.downZone,
          x,
          y,
          dx: 0,
          dy: 0,
          vx: 0,
          vy: 0,
          speedPxPerSec: 0,
        });
      }
    } else if (this.mode === 'stroking') {
      this.currentZone = zone !== 'none' ? zone : this.currentZone;
      out.push({
        kind: 'stroke',
        zone: this.currentZone,
        x,
        y,
        dx,
        dy,
        vx: this.smoothedVx,
        vy: this.smoothedVy,
        speedPxPerSec: speed,
      });
    } else if (this.mode === 'holding') {
      out.push({
        kind: 'holdMove',
        zone: this.downZone,
        x,
        y,
        dx,
        dy,
        vx: this.smoothedVx,
        vy: this.smoothedVy,
        speedPxPerSec: speed,
      });
    }

    this.lastX = x;
    this.lastY = y;
    this.lastTime = time;
  }

  private handleUp(
    time: number,
    x: number,
    y: number,
    zone: PetZoneKind,
    out: PetGestureEvent[],
  ): void {
    if (this.mode === 'none') return;

    const dt = time - this.lastTime;
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    if (dt > 1e-4 && dx * dx + dy * dy > 1e-4) {
      const ivx = dx / dt;
      const ivy = dy / dt;
      if (this.velocitySamples === 0) {
        this.smoothedVx = ivx;
        this.smoothedVy = ivy;
      } else {
        this.smoothedVx += (ivx - this.smoothedVx) * 0.55;
        this.smoothedVy += (ivy - this.smoothedVy) * 0.55;
      }
      this.lastMoveTime = time;
    }

    const sinceMove = time - this.lastMoveTime;
    const decay = sinceMove > 0.1 ? Math.min(1, Math.max(0, 1 - (sinceMove - 0.1) / 0.15)) : 1;
    const releaseVx = this.smoothedVx * decay;
    const releaseVy = this.smoothedVy * decay;
    const releaseSpeed = Math.hypot(releaseVx, releaseVy);

    if (this.mode === 'pending') {
      const dist = Math.hypot(x - this.downX, y - this.downY);
      if (time - this.downTime <= this.tapMaxSeconds && dist <= this.scaledThresholdPx) {
        const tapZone = zone !== 'none' ? zone : this.downZone;
        out.push({
          kind: 'tap',
          zone: tapZone,
          x,
          y,
          dx: 0,
          dy: 0,
          vx: 0,
          vy: 0,
          speedPxPerSec: 0,
        });
      }
    } else if (this.mode === 'stroking') {
      out.push({
        kind: 'strokeEnd',
        zone: this.currentZone,
        x,
        y,
        dx: 0,
        dy: 0,
        vx: 0,
        vy: 0,
        speedPxPerSec: 0,
      });
    } else if (this.mode === 'holding') {
      out.push({
        kind: 'holdEnd',
        zone: this.downZone,
        x,
        y,
        dx: 0,
        dy: 0,
        vx: releaseVx,
        vy: releaseVy,
        speedPxPerSec: releaseSpeed,
      });
    }

    this.reset();
  }
}

export type PetMoodReaction = 'idle' | 'pet_head' | 'pet_chin' | 'pet_back' | 'boop' | 'happy_hop' | 'swat' | 'held';

export interface PetMoodResult {
  reaction: PetMoodReaction;
  heartsToSpawn: number;
  sparklesToSpawn: number;
  purrPulse: boolean;
  swatted: boolean;
  levelUp: boolean;
  bondLevel: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampAffection(v: number): number {
  return v < 0 ? 0 : v > MOOD_CONSTANTS.maxAffection ? MOOD_CONSTANTS.maxAffection : v;
}

export function computeBondLevel(affection: number): number {
  return 1 + Math.floor(clampAffection(affection) / MOOD_CONSTANTS.affectionPerLevel);
}

/**
 * Pure internal mood tracker ported from `PetMood.cs`.
 * Affection never decays while away (design constitution); joy & annoyance
 * softly settle back toward baseline.
 */
export class PetMood {
  affection = 0;
  joy = 0;
  annoyance = 0;

  private readonly zoneStrokeTimers: Partial<Record<PetZoneKind, number>> = {};
  private readonly recentTapTimes: number[] = [];
  private strokeAffectionInWindow = 0;
  private strokeWindowElapsed = 0;
  private swatIgnoreRemaining = 0;
  private heartAccumulator = 0.35;
  private purrAccumulator = 0.50;

  get bondLevel(): number {
    return computeBondLevel(this.affection);
  }

  get isIgnoringStrokes(): boolean {
    return this.swatIgnoreRemaining > 0;
  }

  stroke(zone: PetZoneKind, dt: number, speedPxPerSec: number): PetMoodResult {
    const base = this.baseResult('idle');
    if (dt <= 0) return base;
    this.advanceTimers(dt, zone);

    if (this.swatIgnoreRemaining > 0) return base;

    if (speedPxPerSec > MOOD_CONSTANTS.roughStrokeSpeedThreshold) {
      this.annoyance = clamp01(this.annoyance + 0.55 * dt);
      this.joy = clamp01(this.joy - 0.30 * dt);
      if (this.annoyance >= 1) {
        return this.triggerSwat(0.65);
      }
      return base;
    }

    if (zone === 'none') return base;
    const pref = LITTLE_VIVI_ZONE_PREFS[zone];

    if (pref.like < 0) {
      const held = (this.zoneStrokeTimers[zone] ?? 0) + dt;
      this.zoneStrokeTimers[zone] = held;
      this.annoyance = clamp01(this.annoyance + 0.25 * dt);
      if (held >= pref.toleranceSeconds) {
        this.zoneStrokeTimers[zone] = 0;
        return this.triggerSwat(clamp01(this.annoyance + 0.45));
      }
      return base;
    }

    // Liked zone stroke
    this.annoyance = clamp01(this.annoyance - 0.18 * dt);
    this.joy = clamp01(this.joy + 0.35 * pref.like * dt);

    const want = MOOD_CONSTANTS.strokeAffectionPerSecond * pref.like * dt;
    const room = Math.max(0, MOOD_CONSTANTS.maxStrokeAffectionPerMinute - this.strokeAffectionInWindow);
    const gained = Math.min(want, room);
    this.strokeAffectionInWindow += gained;
    const levelUp = this.addAffection(gained);

    // Higher joy/bond increases purr & heart frequency slightly
    const joyMult = 1 + this.joy * 0.35;
    this.heartAccumulator += dt * joyMult;
    let hearts = 0;
    while (this.heartAccumulator >= 0.50) {
      this.heartAccumulator -= 0.50;
      hearts++;
    }

    this.purrAccumulator += dt * joyMult;
    let purr = false;
    if (this.purrAccumulator >= 1.0) {
      this.purrAccumulator -= 1.0;
      purr = true;
    }

    const reaction = levelUp ? 'happy_hop' : reactionForStrokeZone(zone);
    return {
      reaction,
      heartsToSpawn: hearts,
      sparklesToSpawn: levelUp ? 4 : 0,
      purrPulse: purr,
      swatted: false,
      levelUp,
      bondLevel: this.bondLevel,
    };
  }

  tap(zone: PetZoneKind, time: number, rngNext: () => number): PetMoodResult {
    for (let i = this.recentTapTimes.length - 1; i >= 0; i--) {
      if (time - this.recentTapTimes[i] > MOOD_CONSTANTS.tripleTapWindowSeconds) {
        this.recentTapTimes.splice(i, 1);
      }
    }
    this.recentTapTimes.push(time);

    if (this.recentTapTimes.length >= MOOD_CONSTANTS.tripleTapCount) {
      this.recentTapTimes.length = 0;
      return this.triggerSwat(clamp01(this.annoyance + 0.45));
    }

    if (this.swatIgnoreRemaining > 0 || zone === 'none') {
      return this.baseResult('idle');
    }

    const pref = LITTLE_VIVI_ZONE_PREFS[zone];
    const liked = pref.like >= 0;
    let gain = 0;
    if (liked) {
      this.joy = clamp01(this.joy + 0.08);
      const room = Math.max(0, MOOD_CONSTANTS.maxStrokeAffectionPerMinute - this.strokeAffectionInWindow);
      gain = Math.min(0.15, room);
      this.strokeAffectionInWindow += gain;
    } else {
      this.annoyance = clamp01(this.annoyance + 0.12);
    }

    const levelUp = this.addAffection(gain);
    const reaction: PetMoodReaction = levelUp ? 'happy_hop' : 'boop';
    return {
      reaction,
      heartsToSpawn: liked && rngNext() < 0.6 ? 1 : 0,
      sparklesToSpawn: levelUp ? 4 : 0,
      purrPulse: false,
      swatted: false,
      levelUp,
      bondLevel: this.bondLevel,
    };
  }

  tick(dt: number): void {
    if (dt <= 0) return;
    this.advanceTimers(dt, 'none');
    this.joy = clamp01(this.joy - 0.04 * dt);
    this.annoyance = clamp01(this.annoyance - 0.08 * dt);
  }

  /** Applies mood & bond boost from playing with a toy (yarn / feather). */
  played(): PetMoodResult {
    this.joy = clamp01(this.joy + 0.35);
    this.annoyance = clamp01(this.annoyance - 0.15);
    const levelUp = this.addAffection(1.5);
    return {
      reaction: 'happy_hop',
      heartsToSpawn: 2,
      sparklesToSpawn: 0,
      purrPulse: false,
      swatted: false,
      levelUp,
      bondLevel: this.bondLevel,
    };
  }

  /** Applies mood & bond boost from eating a fish treat. */
  fed(): PetMoodResult {
    this.joy = clamp01(this.joy + 0.45);
    this.annoyance = clamp01(this.annoyance - 0.25);
    const levelUp = this.addAffection(3.5);
    return {
      reaction: levelUp ? 'happy_hop' : 'idle',
      heartsToSpawn: 3,
      sparklesToSpawn: 0,
      purrPulse: false,
      swatted: false,
      levelUp,
      bondLevel: this.bondLevel,
    };
  }

  resetZoneTimers(): void {
    for (const key of Object.keys(this.zoneStrokeTimers) as PetZoneKind[]) {
      delete this.zoneStrokeTimers[key];
    }
    this.heartAccumulator = 0.35;
    this.purrAccumulator = 0.50;
  }

  private advanceTimers(dt: number, activeZone: PetZoneKind): void {
    if (this.swatIgnoreRemaining > 0) {
      this.swatIgnoreRemaining = Math.max(0, this.swatIgnoreRemaining - dt);
    }
    this.strokeWindowElapsed += dt;
    if (this.strokeWindowElapsed >= 60) {
      this.strokeWindowElapsed -= 60;
      this.strokeAffectionInWindow = 0;
    }
    for (const key of Object.keys(this.zoneStrokeTimers) as PetZoneKind[]) {
      if (key === activeZone) continue;
      const cur = this.zoneStrokeTimers[key] ?? 0;
      if (cur > 0) {
        this.zoneStrokeTimers[key] = Math.max(0, cur - dt * 0.5);
      }
    }
  }

  private addAffection(delta: number): boolean {
    if (delta <= 0) return false;
    const before = this.bondLevel;
    const next = clampAffection(this.affection + delta);
    if (Math.abs(next - this.affection) < 1e-6) return false;
    this.affection = next;
    return this.bondLevel > before;
  }

  private triggerSwat(newAnnoyance: number): PetMoodResult {
    this.annoyance = clamp01(newAnnoyance);
    this.joy = clamp01(this.joy - 0.25);
    this.swatIgnoreRemaining = MOOD_CONSTANTS.ignoreAfterSwatSeconds;
    return {
      reaction: 'swat',
      heartsToSpawn: 0,
      sparklesToSpawn: 0,
      purrPulse: false,
      swatted: true,
      levelUp: false,
      bondLevel: this.bondLevel,
    };
  }

  private baseResult(reaction: PetMoodReaction): PetMoodResult {
    return {
      reaction,
      heartsToSpawn: 0,
      sparklesToSpawn: 0,
      purrPulse: false,
      swatted: false,
      levelUp: false,
      bondLevel: this.bondLevel,
    };
  }
}

function reactionForStrokeZone(zone: PetZoneKind): PetMoodReaction {
  switch (zone) {
    case 'head':
    case 'nose':
      return 'pet_head';
    case 'chin':
      return 'pet_chin';
    case 'back':
      return 'pet_back';
    default:
      return 'idle';
  }
}
