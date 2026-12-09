import type { PetBrainOutput, PetBrainState, PetClipName } from './petBrain';
import type { PetKind } from './petKinds';
import { monitorAt, type WorkAreaRect } from './perch';

const WALK_OR_STAND = new Set<PetClipName>(['idle', 'walk', 'trot', 'run', 'run_stop', 'look_around', 'sit_down', 'stand_up']);

/** A small paint-only bias for the open floor. Bed/window/prop anchors already include their own contact offsets. */
export function flatFloorContactOffset(
  state: Pick<PetBrainState, 'mode' | 'perchedWindowId' | 'perchedOnOrb' | 'inBedId' | 'hopTargetBedId'>,
  output: Pick<PetBrainOutput, 'x' | 'y' | 'clip' | 'bedId' | 'inPropId' | 'hidden' | 'previewTimeSec'>,
  areas: readonly WorkAreaRect[],
  scale: number,
  kind: PetKind = 'little-vivi',
): number {
  if (output.hidden || output.previewTimeSec !== undefined || output.bedId || output.inPropId ||
    state.perchedWindowId !== null || state.perchedOnOrb || state.inBedId || state.hopTargetBedId ||
    state.mode === 'held' || state.mode === 'fall' || state.mode === 'hop_up' ||
    !WALK_OR_STAND.has(output.clip) || !Number.isFinite(scale)) return 0;
  const area = monitorAt(output.x, output.y - 1, areas);
  if (!area || Math.abs(output.y - area.y - area.h) > 1) return 0;
  // Contact calibration from opaque pixels of the default floor stance, with
  // room for shoe/paw vertices to project deeper during faster footfalls.
  // Gugugaga's idle paws are a little higher than his standing/walking feet.
  const gugugagaIdle = kind === 'creator-lifequest-gugugaga' && output.clip === 'idle';
  return Math.max(0, Math.min(gugugagaIdle ? 6 : 5, scale * (gugugagaIdle ? 6.5 : 4)) - .35);
}
