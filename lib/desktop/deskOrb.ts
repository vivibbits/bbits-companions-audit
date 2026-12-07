/**
 * The DeskOrb overlay window.
 *
 * The orb is not a small window that follows the widget — it is a transparent,
 * always-on-top window covering the whole work area, with the widget drawn
 * inside it. That is what makes the fan responsive at all: a window sized to
 * the orb would clip every satellite the moment the orb neared its own edge,
 * and no amount of layout maths can draw outside a window.
 *
 * Everything except the widget is click-through, driven by the interactive-area
 * tracker (`components/game/TauriInteractiveTracker.tsx` →
 * `update_interactive_areas`), so the desktop underneath stays usable.
 *
 * It is also the surface the roaming companion and the docked room will live on
 * later (docs/DESKTOP-SHELL-PLAN.md §4) — one overlay, not three.
 */

import { isTauri } from './desktopWindows';

export const DESK_ORB_LABEL = 'deskorb';
const ORB_URL = '/window/orb';

/** Where the orb sits, as a fraction of the work area. */
export interface StoredOrbPosition {
  x: number;
  y: number;
}

export interface MonitorRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export async function getMonitorWorkAreas(): Promise<MonitorRect[]> {
  if (!isTauri()) return [];
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const rects = await invoke<MonitorRect[]>('get_monitor_work_areas');
    return rects || [];
  } catch (error) {
    console.error('[deskOrb] Could not fetch monitor work areas:', error);
    return [];
  }
}

const POSITION_KEY = 'lifequest.deskorb.position';
const DEFAULT_POSITION: StoredOrbPosition = { x: 0.82, y: 0.34 };

export function readOrbPosition(): StoredOrbPosition {
  if (typeof window === 'undefined') return DEFAULT_POSITION;
  try {
    const raw = window.localStorage.getItem(POSITION_KEY);
    if (!raw) return DEFAULT_POSITION;
    const parsed = JSON.parse(raw) as Partial<StoredOrbPosition>;
    if (typeof parsed?.x !== 'number' || typeof parsed?.y !== 'number') return DEFAULT_POSITION;
    // A stored value outside 0..1 means a corrupt write or an older format;
    // snapping beats spawning the orb off screen.
    return {
      x: Math.min(1, Math.max(0, parsed.x)),
      y: Math.min(1, Math.max(0, parsed.y)),
    };
  } catch {
    return DEFAULT_POSITION;
  }
}

export function writeOrbPosition(position: StoredOrbPosition): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(POSITION_KEY, JSON.stringify(position));
  } catch {
    // A full or blocked storage quota must not break dragging.
  }
}

/**
 * Where the panel sits relative to the orb, in pixels, once it has been moved
 * by hand. `null` means "wherever the placement solver puts it".
 *
 * Stored as an offset rather than a screen position so the panel travels with
 * the orb — they read as one object, and an absolute position would leave the
 * card stranded on the far side of the screen the first time the orb is moved.
 */
export type StoredPanelOffset = { dx: number; dy: number } | null;

const PANEL_OFFSET_KEY = 'lifequest.deskorb.panelOffset';

export function readOrbPanelOffset(): StoredPanelOffset {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PANEL_OFFSET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { dx?: unknown; dy?: unknown };
    if (typeof parsed?.dx !== 'number' || typeof parsed?.dy !== 'number') return null;
    if (!Number.isFinite(parsed.dx) || !Number.isFinite(parsed.dy)) return null;
    return { dx: parsed.dx, dy: parsed.dy };
  } catch {
    return null;
  }
}

export function writeOrbPanelOffset(offset: StoredPanelOffset): void {
  if (typeof window === 'undefined') return;
  try {
    if (offset === null) window.localStorage.removeItem(PANEL_OFFSET_KEY);
    else window.localStorage.setItem(PANEL_OFFSET_KEY, JSON.stringify(offset));
  } catch {
    // A full or blocked storage quota must not break dragging.
  }
}

/**
 * Opens (or focuses) the orb overlay.
 *
 * The native command sizes the overlay to the combined work areas of all
 * monitors. That makes the same orb draggable across display boundaries while
 * still leaving taskbars outside the click-through surface.
 */
export async function openDeskOrb(): Promise<boolean> {
  if (!isTauri()) {
    window.open(ORB_URL, DESK_ORB_LABEL, 'width=1280,height=800');
    return true;
  }

  try {
    const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const existing = await WebviewWindow.getByLabel(DESK_ORB_LABEL);
    if (existing) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('show_desktop_orb');
      return true;
    }

    const created = new WebviewWindow(DESK_ORB_LABEL, {
      url: ORB_URL,
      title: 'LifeQuest — DeskOrb',
      // These are only a creation fallback. `show_desktop_orb` immediately
      // replaces them with the physical union of every monitor work area.
      width: 1280,
      height: 800,
      x: 0,
      y: 0,
      transparent: true,
      decorations: false,
      alwaysOnTop: true,
      // A desk object, not an app: it must not take a taskbar slot, must not
      // steal focus when it appears, and must not be resized into nonsense.
      skipTaskbar: true,
      focus: false,
      resizable: false,
      shadow: false,
      visible: false,
    });

    await new Promise<void>((resolve, reject) => {
      created.once('tauri://created', () => resolve());
      created.once('tauri://error', (e) => reject(e));
      setTimeout(resolve, 4000);
    });
    return true;
  } catch (error) {
    console.error('[deskOrb] Could not open the orb:', error);
    return false;
  }
}

/** Hides the orb without tearing it down, so reopening is instant. */
export async function restDeskOrb(): Promise<void> {
  if (!isTauri()) {
    window.close();
    return;
  }
  try {
    const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const existing = await WebviewWindow.getByLabel(DESK_ORB_LABEL);
    await existing?.hide();
  } catch (error) {
    console.error('[deskOrb] Could not send the orb to rest:', error);
  }
}

export async function closeDeskOrb(): Promise<void> {
  if (!isTauri()) return;
  try {
    const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const existing = await WebviewWindow.getByLabel(DESK_ORB_LABEL);
    await existing?.close();
  } catch (error) {
    console.error('[deskOrb] Could not close the orb:', error);
  }
}

export async function isDeskOrbOpen(): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const existing = await WebviewWindow.getByLabel(DESK_ORB_LABEL);
    if (!existing) return false;
    return await existing.isVisible().catch(() => false);
  } catch {
    return false;
  }
}

/**
 * Puts the current window into click-through overlay mode.
 *
 * Rust tracks this per window label, so turning it on here does not affect the
 * main app window.
 */
export async function enableOverlayClickThrough(): Promise<void> {
  if (!isTauri()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_overlay_mode', { enabled: true });
  } catch (error) {
    console.error('[deskOrb] Could not enable click-through:', error);
  }
}
