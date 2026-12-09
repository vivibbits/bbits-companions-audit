/**
 * Pure desktop surface geometry for Little Vivi:
 * - Multi-monitor work area ground lookup (`groundAt`)
 * - Un-occluded window title-bar perch segments (`visiblePerchSegments`)
 * - Gravity landing lookup (`nearestSurfaceBelow`)
 *
 * All coordinates are overlay-relative CSS pixels with Y growing downward.
 */

export interface WorkAreaRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WindowRect {
  id: string | number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0 = frontmost. Larger z values lie behind smaller z values. */
  z: number;
  focused: boolean;
}

export interface PerchSegment {
  windowId: string | number;
  x1: number;
  x2: number;
  y: number;
  z: number;
  focused: boolean;
}

export interface OrbSurfaceRect {
  x: number;
  y: number;
  w: number;
  h: number;
  open: boolean;
}

export interface Surface {
  /** 'prop' = the flat top of a placed item (toys only in I5; see placedProps `propToySurfaces`). */
  kind: 'ground' | 'window' | 'orb' | 'prop';
  y: number;
  x1: number;
  x2: number;
  windowId?: string | number;
  propId?: string;
  /** This physical top must support the toy's central contact patch. */
  toyFit?: boolean;
}

export const DEFAULT_CAT_WIDTH_PX = 96;
export const DEFAULT_ORB_SIT_OFFSET_PX = 6;
export const DEFAULT_EDGE_TOLERANCE_PX = 8;
/**
 * Room needed above a window's top edge for her to stand there and stay on screen.
 * A maximized/snapped-top window has its top at the work-area top: standing on it
 * would put her body above the screen, so such edges are not perches.
 * Sized for the largest cat scale (1.25 x ~112 px).
 */
export const DEFAULT_PERCH_HEADROOM_PX = 140;
const DEFAULT_FALLBACK_WORK_AREA: WorkAreaRect = { x: 0, y: 0, w: 1280, h: 800 };

export function normalizedWorkAreas(workAreas: readonly WorkAreaRect[]): readonly WorkAreaRect[] {
  return workAreas && workAreas.length > 0 ? workAreas : [DEFAULT_FALLBACK_WORK_AREA];
}

function sameRect(a: WorkAreaRect, b: WorkAreaRect): boolean {
  return a === b || (a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);
}

/**
 * Returns the monitor work area containing `(x, y)`, or `null` if the point
 * lies in a dead zone outside all work areas.
 * On shared seams (e.g. vertical stacks), prefers the area whose interior lies
 * above `y` (`y > wa.y`) so a ground edge belongs to the upper monitor.
 */
export function monitorAt(
  x: number,
  y: number,
  workAreas: readonly WorkAreaRect[],
): WorkAreaRect | null {
  if (!workAreas || workAreas.length === 0) return null;
  let best: WorkAreaRect | null = null;
  let bestRank = -1;

  for (let i = 0; i < workAreas.length; i++) {
    const wa = workAreas[i];
    if (wa.w <= 0 || wa.h <= 0) continue;
    if (x < wa.x || x > wa.x + wa.w || y < wa.y || y > wa.y + wa.h) continue;
    const rank = (y > wa.y ? 2 : 0) + (x > wa.x && x < wa.x + wa.w ? 1 : 0);
    if (rank > bestRank) {
      best = wa;
      bestRank = rank;
    }
  }
  return best;
}

/**
 * Returns the work area touching `workArea`'s `'left'` or `'right'` edge
 * (edge x difference within `tolerancePx`, default 8 px) with positive vertical overlap,
 * or `null` if no neighbour touches that edge.
 */
export function edgeNeighbor(
  workArea: WorkAreaRect,
  side: 'left' | 'right',
  workAreas: readonly WorkAreaRect[],
  tolerancePx: number = DEFAULT_EDGE_TOLERANCE_PX,
): WorkAreaRect | null {
  if (!workAreas || workAreas.length === 0) return null;
  const waLeft = workArea.x;
  const waRight = workArea.x + workArea.w;
  const waTop = workArea.y;
  const waBottom = workArea.y + workArea.h;

  let best: WorkAreaRect | null = null;
  let bestContainsGround = false;
  let bestGroundDiff = Infinity;
  let bestOverlap = 0;

  for (let i = 0; i < workAreas.length; i++) {
    const other = workAreas[i];
    if (other.w <= 0 || other.h <= 0 || sameRect(workArea, other)) continue;

    const xDist =
      side === 'right'
        ? Math.abs(other.x - waRight)
        : Math.abs(other.x + other.w - waLeft);
    if (xDist > tolerancePx) continue;

    const overlapTop = Math.max(waTop, other.y);
    const overlapBottom = Math.min(waBottom, other.y + other.h);
    const vOverlap = overlapBottom - overlapTop;
    if (vOverlap <= 0) continue;

    const otherBottom = other.y + other.h;
    const containsGround = waBottom >= other.y && waBottom <= otherBottom;
    const groundDiff = Math.abs(otherBottom - waBottom);

    if (
      !best ||
      (containsGround && !bestContainsGround) ||
      (containsGround === bestContainsGround && groundDiff < bestGroundDiff) ||
      (containsGround === bestContainsGround && groundDiff === bestGroundDiff && vOverlap > bestOverlap)
    ) {
      best = other;
      bestContainsGround = containsGround;
      bestGroundDiff = groundDiff;
      bestOverlap = vOverlap;
    }
  }

  return best;
}

/**
 * Returns the work area closest to `(x, y)` (by Euclidean distance to its bounds).
 */
export function nearestWorkArea(
  x: number,
  y: number,
  workAreas: readonly WorkAreaRect[],
): WorkAreaRect {
  const areas = normalizedWorkAreas(workAreas);
  let best = areas[0];
  let bestDist = Infinity;

  for (let i = 0; i < areas.length; i++) {
    const wa = areas[i];
    if (wa.w <= 0 || wa.h <= 0) continue;
    const cx = x < wa.x ? wa.x : x > wa.x + wa.w ? wa.x + wa.w : x;
    const cy = y < wa.y ? wa.y : y > wa.y + wa.h ? wa.y + wa.h : y;
    const dist = Math.hypot(x - cx, y - cy);
    if (dist < bestDist) {
      bestDist = dist;
      best = wa;
    }
  }
  return best;
}

export function groundSurfaceForMonitor(wa: WorkAreaRect): Surface {
  return {
    kind: 'ground',
    y: wa.y + wa.h,
    x1: wa.x,
    x2: wa.x + wa.w,
  };
}

/**
 * Computes all monitors reachable from `start` via ground-level edge travel
 * (`same height`, `lower neighbour` via fall, or `higher neighbour` with rise <= `maxJumpHeight`).
 * Maps each reachable `WorkAreaRect` to the initial edge direction (`'left' | 'right'`)
 * from `start` (`null` for `start` itself).
 */
export function reachableMonitorsFrom(
  start: WorkAreaRect,
  workAreas: readonly WorkAreaRect[],
  maxJumpHeight: number,
  tolerancePx: number = DEFAULT_EDGE_TOLERANCE_PX,
): Map<WorkAreaRect, 'left' | 'right' | null> {
  const result = new Map<WorkAreaRect, 'left' | 'right' | null>();
  result.set(start, null);
  const queue: WorkAreaRect[] = [start];

  for (let qi = 0; qi < queue.length; qi++) {
    const curr = queue[qi];
    const currGroundY = curr.y + curr.h;
    const sides: readonly ('left' | 'right')[] = ['left', 'right'];
    for (let si = 0; si < sides.length; si++) {
      const side = sides[si];
      const nb = edgeNeighbor(curr, side, workAreas, tolerancePx);
      if (!nb || result.has(nb)) continue;
      const nbGroundY = nb.y + nb.h;
      const rise = currGroundY - nbGroundY;
      // Traversable if lower/same height (rise <= 2) or higher within maxJumpHeight.
      if (rise <= 2 || rise <= maxJumpHeight) {
        const firstSide = result.get(curr) ?? side;
        result.set(nb, firstSide);
        queue.push(nb);
      }
    }
  }

  return result;
}

interface Span {
  x1: number;
  x2: number;
}

function subtractSpan(spans: Span[], cutX1: number, cutX2: number): Span[] {
  if (cutX2 <= cutX1 || spans.length === 0) return spans;
  const out: Span[] = [];
  for (let i = 0; i < spans.length; i++) {
    const s = spans[i];
    if (cutX2 <= s.x1 || cutX1 >= s.x2) {
      out.push(s);
      continue;
    }
    if (cutX1 > s.x1) {
      out.push({ x1: s.x1, x2: cutX1 });
    }
    if (cutX2 < s.x2) {
      out.push({ x1: cutX2, x2: s.x2 });
    }
  }
  return out;
}

function unionSpans(spans: Span[]): Span[] {
  if (spans.length <= 1) return spans;
  const sorted = spans.slice().sort((a, b) => a.x1 - b.x1);
  const out: Span[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = out[out.length - 1];
    const curr = sorted[i];
    if (curr.x1 <= prev.x2) {
      prev.x2 = Math.max(prev.x2, curr.x2);
    } else {
      out.push({ x1: curr.x1, x2: curr.x2 });
    }
  }
  return out;
}

/**
 * Computes un-occluded top-edge segments of real desktop windows clipped to
 * monitor work areas and filtered by `minWidth`.
 */
export function visiblePerchSegments(
  windows: readonly WindowRect[],
  workAreas: readonly WorkAreaRect[],
  minWidth: number = DEFAULT_CAT_WIDTH_PX,
  minHeadroom: number = DEFAULT_PERCH_HEADROOM_PX,
): PerchSegment[] {
  if (!windows || windows.length === 0) return [];
  const areas = workAreas.length > 0 ? workAreas : [DEFAULT_FALLBACK_WORK_AREA];
  const sorted = windows.slice().sort((a, b) => a.z - b.z);
  const result: PerchSegment[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const win = sorted[i];
    if (win.w < minWidth || win.h <= 0) continue;

    const winLeft = win.x;
    const winRight = win.x + win.w;

    // Clip the window's top edge to monitors whose vertical bounds contain `win.y`.
    const monitorClips: Span[] = [];
    for (let m = 0; m < areas.length; m++) {
      const wa = areas[m];
      // Needs headroom above the edge inside this monitor, or she would be off-screen.
      if (win.y >= wa.y + minHeadroom && win.y <= wa.y + wa.h) {
        const cx1 = Math.max(winLeft, wa.x);
        const cx2 = Math.min(winRight, wa.x + wa.w);
        if (cx2 > cx1) {
          monitorClips.push({ x1: cx1, x2: cx2 });
        }
      }
    }
    if (monitorClips.length === 0) continue;

    let remaining = unionSpans(monitorClips);

    // Subtract any higher-priority window (`other.z < win.z`) covering `win.y`.
    for (let j = 0; j < i; j++) {
      const higher = sorted[j];
      if (higher.z >= win.z || higher.w <= 0 || higher.h <= 0) continue;
      if (higher.y <= win.y && higher.y + higher.h > win.y) {
        remaining = subtractSpan(remaining, higher.x, higher.x + higher.w);
        if (remaining.length === 0) break;
      }
    }

    for (let k = 0; k < remaining.length; k++) {
      const seg = remaining[k];
      if (seg.x2 - seg.x1 >= minWidth) {
        result.push({
          windowId: win.id,
          x1: seg.x1,
          x2: seg.x2,
          y: win.y,
          z: win.z,
          focused: win.focused,
        });
      }
    }
  }

  return result;
}

/**
 * Finds the ground surface (bottom edge of the work area) at horizontal position `x`.
 * Picks the monitor containing `x`, or the horizontally nearest monitor if outside all.
 */
export function groundAt(x: number, workAreas: readonly WorkAreaRect[]): Surface {
  const areas = workAreas.length > 0 ? workAreas : [DEFAULT_FALLBACK_WORK_AREA];
  let best = areas[0];
  let bestDist = Infinity;

  for (let i = 0; i < areas.length; i++) {
    const wa = areas[i];
    const left = wa.x;
    const right = wa.x + wa.w;
    if (x >= left && x <= right) {
      // If monitors are stacked vertically, prefer the lowest bottom edge.
      if (bestDist > 0 || wa.y + wa.h > best.y + best.h) {
        best = wa;
        bestDist = 0;
      }
      continue;
    }
    const dist = x < left ? left - x : x - right;
    if (dist < bestDist) {
      bestDist = dist;
      best = wa;
    }
  }

  return {
    kind: 'ground',
    y: best.y + best.h,
    x1: best.x,
    x2: best.x + best.w,
  };
}

/**
 * Returns the top platform surface of the DeskOrb when closed, or `null` when open/absent.
 */
export function orbSurface(
  orb: OrbSurfaceRect | null | undefined,
  sitOffsetPx: number = DEFAULT_ORB_SIT_OFFSET_PX,
): Surface | null {
  if (!orb || orb.open || orb.w <= 0 || orb.h <= 0) return null;
  return {
    kind: 'orb',
    y: orb.y + sitOffsetPx,
    x1: orb.x,
    x2: orb.x + orb.w,
  };
}

/**
 * Finds the closest surface (window top edge, closed orb top, or monitor ground) directly below `(x, y)`.
 */
export function nearestSurfaceBelow(
  x: number,
  y: number,
  windows: readonly WindowRect[],
  workAreas: readonly WorkAreaRect[],
  minWidth: number = DEFAULT_CAT_WIDTH_PX,
  orb: OrbSurfaceRect | null = null,
  orbSitOffsetPx: number = DEFAULT_ORB_SIT_OFFSET_PX,
  /** Extra flat tops (placed items) that count like window tops. Empty = legacy behaviour. */
  extraSurfaces: readonly Surface[] = [],
): Surface {
  const areas = normalizedWorkAreas(workAreas);
  let ground: Surface | null = null;
  let bestGroundY = Infinity;
  for (let i = 0; i < areas.length; i++) {
    const wa = areas[i];
    if (wa.w <= 0 || wa.h <= 0) continue;
    if (x >= wa.x && x <= wa.x + wa.w) {
      const gy = wa.y + wa.h;
      if (gy >= y - 2 && gy < bestGroundY) {
        bestGroundY = gy;
        ground = groundSurfaceForMonitor(wa);
      }
    }
  }
  if (!ground) {
    ground = groundAt(x, areas);
    bestGroundY = ground.y >= y - 2 ? ground.y : Infinity;
  }
  let best: Surface = ground;
  let bestY = bestGroundY;

  const orbPlatform = orbSurface(orb, orbSitOffsetPx);
  if (
    orbPlatform &&
    x >= orbPlatform.x1 &&
    x <= orbPlatform.x2 &&
    orbPlatform.y >= y - 2 &&
    orbPlatform.y < bestY
  ) {
    bestY = orbPlatform.y;
    best = orbPlatform;
  }

  const segments = visiblePerchSegments(windows, workAreas, minWidth);
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (x >= seg.x1 && x <= seg.x2 && seg.y >= y - 2 && seg.y < bestY) {
      bestY = seg.y;
      best = {
        kind: 'window',
        y: seg.y,
        x1: seg.x1,
        x2: seg.x2,
        windowId: seg.windowId,
      };
    }
  }

  for (let i = 0; i < extraSurfaces.length; i++) {
    const s = extraSurfaces[i];
    if (x >= s.x1 && x <= s.x2 && s.y >= y - 2 && s.y < bestY) {
      bestY = s.y;
      best = s;
    }
  }

  return best;
}
