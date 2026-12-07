import { isTauri } from '../desktopWindows';
import type { WindowRect, WorkAreaRect } from './perch';

export interface CursorPoint {
  x: number;
  y: number;
  /** A mouse button is held anywhere on screen (Tauri only; seen through click-through). */
  pressed?: boolean;
}

export interface WindowsSnapshot {
  windows: WindowRect[];
  fullscreen: boolean;
}

/**
 * Seam for desktop OS signals (cursor, open window rects, monitor work areas),
 * mirroring Unity's `IPetPointerSource` so Tauri and the browser preview share
 * the exact same `DeskPetLayer` brain loop.
 */
export interface PetSignals {
  subscribeCursor(cb: (pos: CursorPoint | null) => void): () => void;
  subscribeWindows(cb: (snapshot: WindowsSnapshot) => void): () => void;
  subscribeWorkAreas(cb: (areas: WorkAreaRect[]) => void): () => void;
  setEnabled(enabled: boolean, perch: boolean): void;
}

function currentDpr(): number {
  if (typeof window === 'undefined') return 1;
  const dpr = window.devicePixelRatio;
  return typeof dpr === 'number' && Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
}

function fallbackWorkArea(): WorkAreaRect[] {
  if (typeof window === 'undefined') return [{ x: 0, y: 0, w: 1280, h: 800 }];
  return [{ x: 0, y: 0, w: window.innerWidth || 1280, h: window.innerHeight || 800 }];
}

let eventModulePromise: Promise<typeof import('@tauri-apps/api/event')> | null = null;

function loadTauriEventModule() {
  if (!eventModulePromise) {
    eventModulePromise = import('@tauri-apps/api/event');
  }
  return eventModulePromise;
}

function subscribeTauriEvent<T>(eventName: string, handler: (payload: T) => void): () => void {
  if (!isTauri()) return () => {};
  let disposed = false;
  let unlisten: (() => void) | null = null;

  void loadTauriEventModule()
    .then(({ listen }) =>
      listen<T>(eventName, (event) => {
        if (disposed || !event.payload) return;
        handler(event.payload);
      }),
    )
    .then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    })
    .catch(() => undefined);

  return () => {
    disposed = true;
    unlisten?.();
    unlisten = null;
  };
}

/**
 * Production Tauri signal source.
 * Converts physical pixel coordinates from `desktop-pet-cursor` and
 * `desktop-pet-windows` to overlay-relative CSS pixels using `window.devicePixelRatio`.
 */
export function createTauriPetSignals(): PetSignals {
  return {
    setEnabled(enabled: boolean, perch: boolean) {
      if (!isTauri()) return;
      void import('@tauri-apps/api/core')
        .then(({ invoke }) => invoke('desktop_pet_enable', { enabled, perch }))
        .catch(() => undefined);
    },

    subscribeCursor(cb) {
      return subscribeTauriEvent<{ x: number; y: number; pressed?: boolean }>('desktop-pet-cursor', (payload) => {
        const dpr = currentDpr();
        cb({ x: payload.x / dpr, y: payload.y / dpr, pressed: payload.pressed === true });
      });
    },

    subscribeWindows(cb) {
      return subscribeTauriEvent<{
        windows?: Array<{
          id: string | number;
          x: number;
          y: number;
          w: number;
          h: number;
          z: number;
          focused: boolean;
        }>;
        fullscreen?: boolean;
      }>('desktop-pet-windows', (payload) => {
        const dpr = currentDpr();
        const rawWindows = Array.isArray(payload.windows) ? payload.windows : [];
        const windows: WindowRect[] = rawWindows.map((w) => ({
          id: w.id,
          x: w.x / dpr,
          y: w.y / dpr,
          w: w.w / dpr,
          h: w.h / dpr,
          z: w.z,
          focused: Boolean(w.focused),
        }));
        cb({ windows, fullscreen: Boolean(payload.fullscreen) });
      });
    },

    subscribeWorkAreas(cb) {
      if (typeof window === 'undefined') {
        cb(fallbackWorkArea());
        return () => {};
      }
      let disposed = false;
      const refresh = () => {
        if (!isTauri()) {
          if (!disposed) cb(fallbackWorkArea());
          return;
        }
        void import('../deskOrb')
          .then((mod) => (typeof mod.getMonitorWorkAreas === 'function' ? mod.getMonitorWorkAreas() : []))
          .then((rects) => {
            if (disposed) return;
            cb(rects.length > 0 ? rects : fallbackWorkArea());
          })
          .catch(() => {
            if (!disposed) cb(fallbackWorkArea());
          });
      };

      refresh();
      window.addEventListener('resize', refresh);
      return () => {
        disposed = true;
        window.removeEventListener('resize', refresh);
      };
    },
  };
}

export interface BrowserPetSignalHost extends PetSignals {
  pushCursor(pos: CursorPoint | null): void;
  pushWindows(snapshot: WindowsSnapshot): void;
  pushWorkAreas(areas: WorkAreaRect[]): void;
}

/**
 * Browser-only signal source for `/dev/pet-preview` and tests.
 * Driven by real DOM pointer events and draggable div rects.
 */
export function createBrowserPetSignals(
  initialWorkAreas: WorkAreaRect[] = fallbackWorkArea(),
): BrowserPetSignalHost {
  const cursorSubs = new Set<(pos: CursorPoint | null) => void>();
  const windowSubs = new Set<(snapshot: WindowsSnapshot) => void>();
  const workAreaSubs = new Set<(areas: WorkAreaRect[]) => void>();

  let latestCursor: CursorPoint | null = null;
  let latestWindows: WindowsSnapshot = { windows: [], fullscreen: false };
  let latestWorkAreas: WorkAreaRect[] = initialWorkAreas;

  return {
    setEnabled() {
      // Browser preview has no Rust daemon to toggle.
    },
    subscribeCursor(cb) {
      cursorSubs.add(cb);
      cb(latestCursor);
      return () => cursorSubs.delete(cb);
    },
    subscribeWindows(cb) {
      windowSubs.add(cb);
      cb(latestWindows);
      return () => windowSubs.delete(cb);
    },
    subscribeWorkAreas(cb) {
      workAreaSubs.add(cb);
      cb(latestWorkAreas);
      return () => workAreaSubs.delete(cb);
    },
    pushCursor(pos) {
      latestCursor = pos;
      cursorSubs.forEach((cb) => cb(pos));
    },
    pushWindows(snapshot) {
      latestWindows = snapshot;
      windowSubs.forEach((cb) => cb(snapshot));
    },
    pushWorkAreas(areas) {
      latestWorkAreas = areas.length > 0 ? areas : fallbackWorkArea();
      workAreaSubs.forEach((cb) => cb(latestWorkAreas));
    },
  };
}
