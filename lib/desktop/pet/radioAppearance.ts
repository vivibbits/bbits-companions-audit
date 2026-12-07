import { BLADE_STICKER_DATA_LIMIT, isStoredBladeSticker } from './radioBladeImage';

export type RadioBladePattern = 'stripes' | 'stars' | 'petals';
export type RadioFinMotion = 'off' | 'shutter' | 'fan';
export interface RadioAppearance {
  color: string;
  glow: number;
  motion: RadioFinMotion;
  placementOverride?: 'furniture' | 'hover';
  bladePaint?: string;
  bladePattern?: RadioBladePattern;
  bladeSticker?: string;
}

export const DEFAULT_RADIO_APPEARANCE: RadioAppearance = Object.freeze({ color: '#62dbc5', glow: 0.58, motion: 'shutter' });
const STORAGE = 'lifequest.deskpet.radio-appearance.v1';
const MAX_RADIOS = 40;

function validLook(value: unknown): RadioAppearance {
  if (!value || typeof value !== 'object') return DEFAULT_RADIO_APPEARANCE;
  const raw = value as Partial<RadioAppearance>;
  return {
    color: typeof raw.color === 'string' && /^#[\da-f]{6}$/i.test(raw.color) ? raw.color.toLowerCase() : DEFAULT_RADIO_APPEARANCE.color,
    glow: typeof raw.glow === 'number' && Number.isFinite(raw.glow) ? Math.max(0, Math.min(1, raw.glow)) : DEFAULT_RADIO_APPEARANCE.glow,
    ...(raw.placementOverride === 'furniture' || raw.placementOverride === 'hover' ? { placementOverride: raw.placementOverride } : {}),
    ...(typeof raw.bladePaint === 'string' && /^#[\da-f]{6}$/i.test(raw.bladePaint) ? { bladePaint: raw.bladePaint.toLowerCase() } : {}),
    ...(raw.bladePattern === 'stripes' || raw.bladePattern === 'stars' || raw.bladePattern === 'petals' ? { bladePattern: raw.bladePattern } : {}),
    ...(isStoredBladeSticker(raw.bladeSticker) ? { bladeSticker: raw.bladeSticker } : {}),
    motion: raw.motion === 'off' || raw.motion === 'fan' || raw.motion === 'shutter' ? raw.motion : DEFAULT_RADIO_APPEARANCE.motion,
  };
}

function load(): Record<string, RadioAppearance> {
  try {
    const value = window.localStorage.getItem(STORAGE) ?? '{}';
    if (value.length > MAX_RADIOS * (BLADE_STICKER_DATA_LIMIT + 480)) return {};
    const data = JSON.parse(value);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    return Object.fromEntries(Object.entries(data).filter(([id]) => isRadioId(id)).slice(0, MAX_RADIOS).map(([id, look]) => [id, validLook(look)]));
  } catch { return {}; }
}

function isRadioId(id: string): boolean { return /^workshop-retro_boombox(?:[.:#_~-][\w-]{1,70})?$/.test(id); }

let looks: Record<string, RadioAppearance> | undefined;
const listeners = new Set<() => void>();
const previews = new Map<string, { end: number; motion?: RadioFinMotion }>();
export function previewRadioAppearance(id: string, motion?: RadioFinMotion) {
  if (!isRadioId(id)) return;
  previews.set(id, { end: performance.now() + 4000, motion });
  listeners.forEach(listener => listener());
}
export function isRadioAppearancePreviewing(id: string, now: number) {
  const preview = previews.get(id);
  if (!preview) return false;
  if (now < preview.end) return true;
  previews.delete(id);
  return false;
}
export function radioPlaybackAppearance(id: string, now: number): RadioAppearance {
  const look = getRadioAppearance(id);
  const motion = isRadioAppearancePreviewing(id, now) ? previews.get(id)?.motion : undefined;
  return motion ? { ...look, motion } : look;
}
export function getRadioAppearance(id: string): RadioAppearance {
  looks ??= load();
  return looks[id] ?? DEFAULT_RADIO_APPEARANCE;
}
export function subscribeRadioAppearance(callback: () => void) {
  listeners.add(callback);
  return () => { listeners.delete(callback); };
}
export function updateRadioAppearance(id: string, patch: Partial<RadioAppearance> | null): boolean {
  if (!isRadioId(id)) return false;
  const current = getRadioAppearance(id);
  const next = { ...looks };
  if (patch) {
    // Keep storage bounded even if the player makes and customizes many copies.
    if (!next[id] && Object.keys(next).length >= MAX_RADIOS) return false;
    next[id] = validLook({ ...current, ...patch });
  } else delete next[id];
  looks = next;
  let saved = false;
  try { window.localStorage.setItem(STORAGE, JSON.stringify(next)); saved = true; } catch { /* still visible for this session */ }
  listeners.forEach(listener => listener());
  return saved;
}
if (typeof window !== 'undefined') window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE && event.key !== null) return;
  looks = load();
  listeners.forEach(listener => listener());
});
