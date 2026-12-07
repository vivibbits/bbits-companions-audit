import { getPetKind, type PetKind } from './petKinds';

/** Face texture names are defined by each pet's expression manifest. */
export type FaceName = string;

export interface FaceBeat {
  t: number;
  face: FaceName;
}

/** Prefer the requested behavior over a different, visual fallback clip. */
export function expressionClip(requested: string, authored: string | null, kind: PetKind): string {
  const beats = (getPetKind(kind).expressions.clips as Readonly<Record<string, readonly FaceBeat[]>>)[requested];
  return beats?.length ? requested : authored ?? requested;
}

/** Face for `clip` at `clipTime` seconds into it (looping clips pass the wrapped time). */
export function faceForClip(clip: string, clipTime: number, kind: PetKind = 'little-vivi'): FaceName {
  const beats = (getPetKind(kind).expressions.clips as Readonly<Record<string, readonly FaceBeat[]>>)[clip];
  if (!beats || beats.length === 0) return 'face_open';
  let face = beats[0].face;
  for (let i = 0; i < beats.length; i++) {
    if (clipTime + 1e-6 >= beats[i].t) face = beats[i].face;
    else break;
  }
  return face;
}

/**
 * Random blinks only replace the open face; expressive faces (happy, sleep, yawn, lick) are left alone.
 * `rand` returns [0,1). Returns the face to show and the next blink start time.
 */
export function applyBlink(
  base: FaceName,
  nowSec: number,
  nextBlinkAtSec: number,
  rand: () => number,
  kind: PetKind = 'little-vivi',
): { face: FaceName; nextBlinkAtSec: number } {
  const BLINK = getPetKind(kind).expressions.blink;
  let next = nextBlinkAtSec;
  if (!Number.isFinite(next)) next = nowSec + BLINK.minGapSec + rand() * (BLINK.maxGapSec - BLINK.minGapSec);
  if (nowSec >= next + BLINK.durationSec) {
    next = nowSec + BLINK.minGapSec + rand() * (BLINK.maxGapSec - BLINK.minGapSec);
  }
  const blinking = base === 'face_open' && nowSec >= next && nowSec < next + BLINK.durationSec;
  if (!blinking) return { face: base, nextBlinkAtSec: next };
  const phase = (nowSec - next) / BLINK.durationSec;
  const half = 'halfFace' in BLINK ? BLINK.halfFace : undefined;
  const face = half && (phase < .28 || phase >= .72) ? half : BLINK.face;
  return { face, nextBlinkAtSec: next };
}
