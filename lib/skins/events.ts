import type { DeckSkinId } from '../../components/atelier/skins';

function isDesktop() {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function broadcastSkin(skinId: DeckSkinId) {
  if (!isDesktop()) return;
  try {
    const { emit } = await import('@tauri-apps/api/event');
    await emit('skin-changed', { skinId });
  } catch (error) {
    console.warn('[Skin] Desktop broadcast unavailable', error);
  }
}

export async function listenForSkin(adopt: (value: unknown) => void): Promise<() => void> {
  if (!isDesktop()) return () => {};
  try {
    const { listen } = await import('@tauri-apps/api/event');
    let active = true;
    const unlisten = await listen<{ skinId: unknown }>('skin-changed', event => {
      if (active) adopt(event.payload?.skinId);
    });
    return () => {
      if (!active) return;
      active = false;
      // Tauri exposes this as a void callback, but its implementation returns
      // a Promise that can reject while the webview resets (Strict Mode/HMR).
      // A detached listener must not update the caller or crash the deck.
      void Promise.resolve().then(() => unlisten()).catch(() => {});
    };
  } catch (error) {
    console.warn('[Skin] Desktop listener unavailable', error);
    return () => {};
  }
}
