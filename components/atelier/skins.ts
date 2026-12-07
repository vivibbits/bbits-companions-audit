/**
 * Command Deck skins — registry and persistence.
 *
 * The token values live in styles/deck-skins.css under `[data-skin="…"]`; this
 * module only knows which skins exist, how to name them, and which one the user
 * last chose. Keeping the values in CSS means a skin switch is one attribute
 * write with no re-render of the token map and no inline style object.
 */

import { useCallback, useEffect, useState } from "react";
import { broadcastSkin, listenForSkin } from "../../lib/skins/events";

export type DeckSkinId = "sunlit-cloudmint" | "cloudmint-breeze" | "seed-packet" | "atelier-light" | "atelier-dark" | "starlight-voyage" | "field-protocol" | "mochi-pop" | "cozy-paper" | "pop-tactical";

export interface DeckSkin {
  id: DeckSkinId;
  /** Shown in the picker. */
  name: string;
  /** One line on what the skin is, in the product's voice. */
  description: string;
  /** Two swatches drawn in the picker: the stock and the primary ink. */
  swatch: { stock: string; ink: string; mark: string };
  scheme: "light" | "dark";
}

export const DECK_SKINS: DeckSkin[] = [
  {
    id: "starlight-voyage",
    name: "Starlight Voyage",
    description: "A night train between stars. Glass panels, hairline frames, cyan and gold.",
    swatch: { stock: "#0b1030", ink: "#eef2fb", mark: "#5fe3ff" },
    scheme: "dark",
  },
  {
    id: "field-protocol",
    name: "Field Protocol",
    description: "An outpost terminal. Charcoal plates, signal yellow and hazard stripes.",
    swatch: { stock: "#14171c", ink: "#eceae4", mark: "#ffd60a" },
    scheme: "dark",
  },
  {
    id: "cozy-paper",
    name: "Cozy Paper",
    description: "Painted paper parts. Cream cards, rose buttons and a sage ribbon.",
    swatch: { stock: "#fff6e8", ink: "#503b38", mark: "#ff8e8a" },
    scheme: "light",
  },
];

export const DEFAULT_DECK_SKIN: DeckSkinId = "cozy-paper";

export const SKIN_STORAGE_KEY = "lifequest-skin";
const MIGRATION_KEY = "lifequest-skin-migrated-v1";

export function isDeckSkinId(value: unknown): value is DeckSkinId {
  return typeof value === "string" && DECK_SKINS.some(skin => skin.id === value);
}

export function readStoredDeckSkin(): DeckSkinId | null {
  if (typeof window === "undefined") return null;
  try {
    const storage = window.localStorage;
    const current = storage.getItem(SKIN_STORAGE_KEY);
    if (isDeckSkinId(current)) return current;
    if (storage.getItem(MIGRATION_KEY) === "done") return null;
    const deck = storage.getItem("lifequest-deck-skin");
    const simple = storage.getItem("lq-skin");
    const theme = storage.getItem("lifequest-atelier-theme");
    const migrated: DeckSkinId | null = isDeckSkinId(deck) ? deck
      : isDeckSkinId(simple) ? simple
      : simple === "off" ? "atelier-light"
      : simple === "on" ? "cloudmint-breeze"
      : theme === "dark" ? "atelier-dark"
      : theme === "light" ? "atelier-light" : null;
    storage.setItem(SKIN_STORAGE_KEY, migrated ?? DEFAULT_DECK_SKIN);
    storage.setItem(MIGRATION_KEY, "done");
    return migrated;
  } catch { return null; }
}

export function skinById(id: DeckSkinId): DeckSkin {
  return DECK_SKINS.find(skin => skin.id === id) ?? DECK_SKINS[0];
}
export const DARK_DECK_SKIN: DeckSkinId = "starlight-voyage";

export const PICKER_DECK_SKINS = [skinById(DEFAULT_DECK_SKIN), skinById(DARK_DECK_SKIN), skinById("pop-tactical")];
export const LEGACY_DECK_SKINS = DECK_SKINS.filter(
  ({ id }) => !PICKER_DECK_SKINS.some(skin => skin.id === id),
);
export const SETTINGS_DECK_SKINS = [...PICKER_DECK_SKINS, ...LEGACY_DECK_SKINS];

export function applyColorScheme(scheme: "light" | "dark") {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", scheme === "dark");
  document.documentElement.style.colorScheme = scheme;
  try { window.localStorage.setItem("theme", scheme); } catch {}
}

export function applySkin(next: DeckSkinId) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.skin = next;
  document.documentElement.dataset.deckSkin = next;
  applyColorScheme(skinById(next).scheme);
}

/** One persisted choice for app, portals and desktop windows. Never remove it on unmount. */
export function useSkin() {
  const [skinId, setSkinId] = useState<DeckSkinId>(() => readStoredDeckSkin() ?? DEFAULT_DECK_SKIN);
  useEffect(() => {
    const adopt = (value: unknown) => {
      if (!isDeckSkinId(value)) return;
      try { window.localStorage.setItem(SKIN_STORAGE_KEY, value); } catch {}
      applySkin(value);
      setSkinId(value);
    };
    adopt(readStoredDeckSkin() ?? DEFAULT_DECK_SKIN);
    const onStorage = (event: StorageEvent) => {
      if (event.key === SKIN_STORAGE_KEY || event.key === "lifequest-deck-skin") adopt(event.newValue);
    };
    const onCustom = (event: Event) => adopt((event as CustomEvent<{ skinId: unknown }>).detail?.skinId);
    window.addEventListener("storage", onStorage);
    window.addEventListener("lifequest-deck-skin-changed", onCustom);
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listenForSkin(adopt).then(cleanup => { if (disposed) cleanup(); else unlisten = cleanup; });
    return () => {
      disposed = true;
      unlisten?.();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("lifequest-deck-skin-changed", onCustom);
    };
  }, []);
  const selectSkin = useCallback((next: DeckSkinId) => {
    applySkin(next);
    setSkinId(next);
    try {
      window.localStorage.setItem(SKIN_STORAGE_KEY, next);
      window.localStorage.setItem("lifequest-deck-skin", next);
    } catch {}
    // In-document sync must work even when localStorage is denied.
    window.dispatchEvent(new CustomEvent("lifequest-deck-skin-changed", { detail: { skinId: next } }));
    void broadcastSkin(next);
  }, []);
  return { skinId, skin: skinById(skinId), selectSkin };
}

export { useSkin as useDeckSkin };
