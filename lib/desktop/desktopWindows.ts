/**
 * Native desktop windows.
 *
 * Inside Tauri each module opens as a real OS window instead of a DOM panel,
 * so the app behaves like a desktop game (independent windows you can move
 * between monitors, alt-tab to, and snap) rather than a single web page.
 *
 * On the web these fall back to browser popups so the same launcher UI works
 * in both places.
 */

export interface DesktopModule {
  /** Stable id; the Tauri window label becomes `module-<id>`. */
  id: string;
  title: string;
  /** Route the window loads. */
  url: string;
  width: number;
  height: number;
}

export const DESKTOP_MODULES: Record<string, DesktopModule> = {
  ...(process.env.NODE_ENV === 'development' ? {
    'companion-release': {
      id: 'companion-release', title: 'Companion public build', url: '/dev/companion-release', width: 1120, height: 780,
    },
  } : {}),
  deck: {
    id: 'deck',
    title: 'Command Deck',
    // The full gamified task surface: Today, Quest Map, Journal, Backpack, Agent.
    url: '/command-deck',
    width: 1500,
    height: 950,
  },
  notes: {
    id: 'notes',
    title: 'Notes',
    url: '/window/notes',
    width: 1000,
    height: 760,
  },
  calendar: {
    id: 'calendar',
    title: 'Calendar',
    url: '/window/calendar',
    width: 1100,
    height: 820,
  },
  chat: {
    id: 'chat',
    title: 'Companion Chat',
    url: '/window/chat',
    width: 520,
    height: 820,
  },
  hermes: {
    id: 'hermes',
    title: 'Hermes Monitor',
    url: '/window/hermes',
    width: 900,
    height: 700,
  },
};

export function isTauri(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
  );
}

const labelFor = (id: string) => `module-${id}`;
const inFlightOpens = new Map<string, Promise<boolean>>();

export interface OpenModuleWindowOptions {
  query?: Record<string, string | number | boolean | undefined>;
}

function moduleUrl(mod: DesktopModule, options?: OpenModuleWindowOptions): string {
  const query = Object.entries(options?.query ?? {})
    .filter((entry): entry is [string, string | number | boolean] => entry[1] !== undefined)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&');
  return query ? `${mod.url}?${query}` : mod.url;
}

/**
 * Opens (or focuses, if already open) a module in its own window.
 * Returns false when the module id is unknown.
 */
export async function openModuleWindow(id: string, options?: OpenModuleWindowOptions): Promise<boolean> {
  const mod = DESKTOP_MODULES[id];
  if (!mod) {
    console.warn(`[desktopWindows] Unknown module: ${id}`);
    return false;
  }
  const url = moduleUrl(mod, options);

  if (!isTauri()) {
    // Prefer a separate browser window, but embedded browsers and popup
    // blockers can return null. Falling back to the route in the current tab
    // makes the action observable instead of silently doing nothing.
    const opened = window.open(
      url,
      labelFor(id),
      `width=${mod.width},height=${mod.height}`,
    );
    if (!opened) window.location.assign(url);
    return true;
  }

  const label = labelFor(id);
  while (inFlightOpens.has(label)) {
    await inFlightOpens.get(label);
  }

  const task = (async (): Promise<boolean> => {
    try {
      const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');

      // Re-opening a module should raise the existing window, not stack duplicates.
      const existing = await WebviewWindow.getByLabel(label);
      if (existing) {
        // A Tauri webview cannot navigate its URL from the window handle. Send a
        // focused event instead, so opening a second item does not discard
        // unsaved state.
        const taskId = options?.query?.taskId;
        if (id === 'deck' && typeof taskId === 'string') {
          const { emitTo } = await import('@tauri-apps/api/event');
          await emitTo(label, 'command-deck-open-task', { taskId });
        }
        const openPath = options?.query?.openPath;
        if (id === 'notes' && typeof openPath === 'string' && openPath.trim()) {
          const { emitTo } = await import('@tauri-apps/api/event');
          await emitTo(label, 'lifequest://open-path', { path: openPath.trim() });
        }
        await existing.unminimize().catch(() => undefined);
        await existing.show().catch(() => undefined);
        await existing.setFocus();
        return true;
      }

      const created = new WebviewWindow(label, {
        url,
        title: `LifeQuest — ${mod.title}`,
        width: mod.width,
        height: mod.height,
        minWidth: 420,
        minHeight: 360,
        resizable: true,
        decorations: true,
        // Module windows are ordinary app windows; only the pet overlay floats.
        alwaysOnTop: false,
        visible: true,
        focus: true,
        center: true,
      });

      await new Promise<void>((resolve, reject) => {
        created.once('tauri://created', () => {
          void created.unminimize().catch(() => undefined);
          void created.show().catch(() => undefined);
          void created.setFocus().catch(() => undefined);
          resolve();
        });
        created.once('tauri://error', (e) => reject(e));
        // Never hang the caller if neither event arrives.
        setTimeout(resolve, 4000);
      });
      return true;
    } catch (error) {
      console.error(`[desktopWindows] Failed to open ${id}:`, error);
      return false;
    }
  })();

  inFlightOpens.set(label, task);
  try {
    return await task;
  } finally {
    if (inFlightOpens.get(label) === task) {
      inFlightOpens.delete(label);
    }
  }
}

export async function closeModuleWindow(id: string): Promise<void> {
  if (!isTauri()) return;
  try {
    const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const existing = await WebviewWindow.getByLabel(labelFor(id));
    await existing?.close();
  } catch (error) {
    console.error(`[desktopWindows] Failed to close ${id}:`, error);
  }
}
