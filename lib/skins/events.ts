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
    return await listen<{ skinId: unknown }>('skin-changed', event => adopt(event.payload.skinId));
  } catch (error) {
    console.warn('[Skin] Desktop listener unavailable', error);
    return () => {};
  }
}
