import { monitorAt, nearestWorkArea, type WorkAreaRect } from './perch';

export interface MenuPlacement {
  left: number;
  top: number;
  /** Cap so a tall menu scrolls inside the screen instead of running off it. */
  maxHeight: number;
}

export interface MenuAvoidRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const MARGIN = 8;
const AVOID_GAP = 12;

function menuHeight(areaHeight: number, compact = false) {
  const usable = Math.max(0, areaHeight - MARGIN * 2);
  return compact ? Math.min(usable, 520, Math.floor(areaHeight * 0.78)) : usable;
}

/** Keep a freely positioned menu in the work area under the drag handle. */
export function fitMovedMenu(
  position: { left: number; top: number },
  size: { w: number; h: number; compact?: boolean },
  workAreas: readonly WorkAreaRect[],
  viewport: { w: number; h: number },
  pointer = { x: position.left + Math.min(size.w / 2, 80), y: position.top + 16 },
): MenuPlacement {
  const screen = workAreas.length
    ? monitorAt(pointer.x, pointer.y, workAreas) ?? nearestWorkArea(pointer.x, pointer.y, workAreas)
    : { x: 0, y: 0, w: viewport.w, h: viewport.h };
  const x1 = Math.max(0, screen.x), y1 = Math.max(0, screen.y);
  const x2 = Math.min(viewport.w, screen.x + screen.w), y2 = Math.min(viewport.h, screen.y + screen.h);
  const area = x2 > x1 && y2 > y1 ? { x1, y1, x2, y2 } : { x1: 0, y1: 0, x2: viewport.w, y2: viewport.h };
  const w = Math.min(size.w, Math.max(0, area.x2 - area.x1 - MARGIN * 2));
  const cap = menuHeight(area.y2 - area.y1, size.compact);
  const h = Math.min(size.h, cap);
  const left = Math.round(Math.max(area.x1 + MARGIN, Math.min(position.left, area.x2 - w - MARGIN)));
  const top = Math.round(Math.max(area.y1 + MARGIN, Math.min(position.top, area.y2 - h - MARGIN)));
  return { left, top, maxHeight: Math.min(cap, Math.max(0, Math.floor(area.y2 - top - MARGIN))) };
}

/**
 * Places the pet menu on the screen it was opened on. The pet overlay is one window spanning the
 * bounding box of every monitor, so with screens of different sizes its own width/height include
 * areas no screen shows; clamping to the window lets the menu hang off a smaller screen.
 * When `avoidRect` is supplied with non-zero dimensions, places the menu beside it (to the right
 * when there is room, otherwise to the left) so the menu does not cover the edited item.
 */
export function fitMenuToScreen(
  anchor: { x: number; y: number },
  size: { w: number; h: number; compact?: boolean },
  workAreas: readonly WorkAreaRect[],
  viewport: { w: number; h: number },
  avoidRect?: MenuAvoidRect | null,
): MenuPlacement {
  const hasAvoid = Boolean(avoidRect && (avoidRect.right > avoidRect.left || avoidRect.bottom > avoidRect.top));
  const refX = hasAvoid ? (avoidRect!.left + avoidRect!.right) / 2 : anchor.x;
  const refY = hasAvoid ? (avoidRect!.top + avoidRect!.bottom) / 2 : anchor.y;
  const screen: WorkAreaRect = workAreas.length > 0
    ? monitorAt(refX, refY, workAreas) ?? nearestWorkArea(refX, refY, workAreas)
    : { x: 0, y: 0, w: viewport.w, h: viewport.h };
  // Also stay inside the overlay window itself (it can lag a monitor change by a frame).
  const x1 = Math.max(screen.x, 0), y1 = Math.max(screen.y, 0);
  const x2 = Math.min(screen.x + screen.w, viewport.w), y2 = Math.min(screen.y + screen.h, viewport.h);
  const area: WorkAreaRect = x2 - x1 > 0 && y2 - y1 > 0 ? { x: x1, y: y1, w: x2 - x1, h: y2 - y1 } : screen;
  const maxHeight = size.compact ? menuHeight(area.h, true) : Math.max(80, menuHeight(area.h));
  const h = Math.min(size.h, maxHeight);
  const w = Math.min(size.w, area.w - MARGIN * 2);
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

  let left = clamp(anchor.x, area.x + MARGIN, area.x + area.w - w - MARGIN);
  let top = clamp(anchor.y - h, area.y + MARGIN, area.y + area.h - h - MARGIN);

  if (hasAvoid && avoidRect) {
    const rightSpace = area.x + area.w - MARGIN - (avoidRect.right + AVOID_GAP);
    const leftSpace = avoidRect.left - AVOID_GAP - (area.x + MARGIN);
    // A narrow touch viewport may not have room beside the launcher.
    // Give the menu its own scroll area above or below before overlapping it.
    if (rightSpace < w && leftSpace < w) {
      const above = Math.floor(avoidRect.top - AVOID_GAP - (area.y + MARGIN));
      const below = Math.floor(area.y + area.h - MARGIN - (avoidRect.bottom + AVOID_GAP));
      const available = Math.max(above, below);
      if (available >= 80) {
        const useAbove = above >= below;
        const visibleHeight = Math.min(h, available);
        return {
          left: Math.round(left),
          top: useAbove ? Math.floor(avoidRect.top - AVOID_GAP - visibleHeight) : Math.ceil(avoidRect.bottom + AVOID_GAP),
          maxHeight: available,
        };
      }
    }
    if (rightSpace >= w) {
      left = avoidRect.right + AVOID_GAP;
    } else if (leftSpace >= w) {
      left = avoidRect.left - AVOID_GAP - w;
    } else if (rightSpace >= leftSpace) {
      left = clamp(avoidRect.right + AVOID_GAP, area.x + MARGIN, area.x + area.w - w - MARGIN);
    } else {
      left = clamp(avoidRect.left - AVOID_GAP - w, area.x + MARGIN, area.x + area.w - w - MARGIN);
    }
    top = clamp(avoidRect.bottom - h, area.y + MARGIN, area.y + area.h - h - MARGIN);
  }

  return {
    // An anchor can still point to the old viewport during resize or rotation.
    left: Math.round(clamp(left, area.x + MARGIN, area.x + area.w - w - MARGIN)),
    top: Math.round(top),
    maxHeight: Math.round(maxHeight),
  };
}
