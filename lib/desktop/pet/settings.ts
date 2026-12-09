import { baseItemId, canWearPetItem, getItemSurface, getPetItem, isBoomboxPropId, isCustomizableWearId, stackFootprintHalfW, stackSupportRoom, ITEM_PX_PER_UNIT, type WearSlot } from './petItems';
import { isValidKeycapSoundProfile, sanitizeHexColor, type KeycapSoundProfileId } from './keycapAudio';
import React from 'react';
import { isAvailablePetKind, type PetKind } from './petKinds';
import { isWearTexture } from './wearTexture';

export const DESK_PET_SETTINGS_KEY = 'lifequest.deskpet.settings';
export const PUBLIC_BUILD_PROFILE_KEY = 'lifequest-public-build-profile-v1';

export const DEV_SIZE_CALIBRATION_CHANGED = 'lifequest:dev-item-size-calibrated';
const PENDING_DEV_ITEM_SIZES = 'lifequest-dev-pending-item-sizes-v1';

export function readPendingDevItemSizes(): Record<string, number> {
  if (process.env.NODE_ENV !== 'development' || typeof window === 'undefined') return {};
  try {
    return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(PENDING_DEV_ITEM_SIZES) ?? '{}') ?? {})
      .filter((entry): entry is [string, number] => Boolean(getPetItem(entry[0])) && typeof entry[1] === 'number' && Number.isFinite(entry[1]))
      .map(([id, size]) => [id, clampObjectSize(size)]));
  } catch { return {}; }
}

export function getDevItemSizeDefault(id: string): number | undefined {
  if (process.env.NODE_ENV !== 'development' || typeof window === 'undefined') return undefined;
  const base = baseItemId(id);
  const pending = readPendingDevItemSizes()[base];
  if (pending !== undefined) return pending;
  try {
    const profile = JSON.parse(localStorage.getItem(PUBLIC_BUILD_PROFILE_KEY) ?? 'null');
    const size = profile?.itemSizes?.[base];
    if (typeof size === 'number' && Number.isFinite(size)) return clampObjectSize(size);
  } catch { /* A missing or invalid draft uses the catalog default. */ }
  return undefined;
}

export function saveDevItemSizeDefault(id: string, size: number): boolean {
  if (process.env.NODE_ENV !== 'development' || typeof window === 'undefined') return false;
  const key = baseItemId(id);
  const item = getPetItem(key);
  if (!item || item.group === 'wear' || !Number.isFinite(size)) return false;
  try {
    const scaled = clampObjectSize(size);
    let draft: { version?: number; themeIds?: unknown; itemIds?: unknown; itemSizes?: Record<string, number> } | null;
    try { draft = JSON.parse(localStorage.getItem(PUBLIC_BUILD_PROFILE_KEY) ?? 'null'); }
    catch { draft = null; }
    if (draft?.version === 1 && Array.isArray(draft.themeIds) && Array.isArray(draft.itemIds)) {
      localStorage.setItem(PUBLIC_BUILD_PROFILE_KEY, JSON.stringify({ ...draft, itemSizes: { ...draft.itemSizes, ...readPendingDevItemSizes(), [key]: scaled } }));
      localStorage.removeItem(PENDING_DEV_ITEM_SIZES);
    } else {
      localStorage.setItem(PENDING_DEV_ITEM_SIZES, JSON.stringify({ ...readPendingDevItemSizes(), [key]: scaled }));
    }
    window.dispatchEvent(new Event(DEV_SIZE_CALIBRATION_CHANGED));
    return true;
  } catch { return false; }
}

export function clearPendingDevItemSizes(): void {
  if (process.env.NODE_ENV === 'development') {
    try { localStorage.removeItem(PENDING_DEV_ITEM_SIZES); } catch { /* Unavailable storage. */ }
  }
}

export function getPetItemSpawnSize(id: string, fallback = 1): number {
  return getDevItemSizeDefault(id) ?? getPetItem(id)?.defaultSize ?? fallback;
}
export const DEFAULT_DESK_PET_SCALE = 0.72;
export const MIN_DESK_PET_SCALE = 0.5;
export const MAX_DESK_PET_SCALE = 1.25;
export const DEFAULT_TOY_SIZE = 1;
export const MIN_TOY_SIZE = 0.5;
export const MAX_TOY_SIZE = 2;
export const MIN_OBJECT_SIZE = 0.5;
export const MAX_OBJECT_SIZE = 2;
export const DEFAULT_BRIGHTNESS = 1;
export const MIN_BRIGHTNESS = 0.6;
export const MAX_BRIGHTNESS = 1.6;
export const TREAT_COOLDOWN_MS = 10 * 60 * 1000;
/** Pet sound effects (petSound.ts): on by default at about a third of full volume. */
export const DEFAULT_SOUNDS_ON = true;
export const DEFAULT_SOUND_VOLUME = 0.35;

/** Pet beds the owner can put on the desktop for Little Vivi to nap or sit in. */
export type BedKind = 'paw' | 'tray' | 'unity-pet-bed' | 'unity-room-bed';

declare const __BBITS_DEV_ROOM_BED__: boolean;
export const hasDevRoomBed = process.env.NODE_ENV === 'development' || (typeof __BBITS_DEV_ROOM_BED__ !== 'undefined' && __BBITS_DEV_ROOM_BED__);

/** Instance-specific adjustment, in CSS px relative to the natural placement. */
export interface ItemPlacementTuning {
  /** Backwards-compatible Y-axis turn. */
  rotation?: number;
  rotationX?: number;
  rotationZ?: number;
  screenOffsetY?: number;
  poseX?: number;
  poseY?: number;
}

export function sanitizePlacementTuning(p: ItemPlacementTuning): ItemPlacementTuning {
  const bounded = (v: unknown, lo: number, hi: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : 0;
  const screenOffsetY = bounded(p.screenOffsetY, -400, 0);
  const poseX = bounded(p.poseX, -140, 140);
  const poseY = bounded(p.poseY, -140, 140);
  const rotationX = bounded(p.rotationX, -180, 180);
  const rotationZ = bounded(p.rotationZ, -180, 180);
  return { ...(rotationX ? { rotationX } : {}), ...(rotationZ ? { rotationZ } : {}), ...(screenOffsetY ? { screenOffsetY } : {}), ...(poseX ? { poseX } : {}), ...(poseY ? { poseY } : {}),
    ...(typeof p.rotation === 'number' && Number.isFinite(p.rotation) ? { rotation: normalizePropRotation(p.rotation) } : {}) };
}

/** A bed placed on the desktop. `y` is the floor line it stands on (overlay CSS px). */
export interface PlacedBed extends ItemPlacementTuning {
  /** Omitted by old saves and the first copy, whose ID is its kind. */
  id?: string;
  kind: BedKind;
  x: number;
  y: number;
  size?: number;
}

/** Clamps a per-object size multiplier to `[MIN_OBJECT_SIZE, MAX_OBJECT_SIZE]`, falling back to 1. */
export function clampObjectSize(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 1;
  const clamped = Math.min(MAX_OBJECT_SIZE, Math.max(MIN_OBJECT_SIZE, v));
  return Math.round(clamped * 100) / 100;
}

const optSize = (v: unknown): { size?: number } => {
  const s = clampObjectSize(v);
  return s !== 1 ? { size: s } : {};
};

export const MAX_PLACED_BEDS = 12;
export function bedInstanceId(bed: Pick<PlacedBed, 'kind' | 'id'>): string { return bed.id ?? bed.kind; }

/** Cleans placements, preserving the canonical ID of old single-bed saves. */
export function sanitizeBeds(raw: unknown): PlacedBed[] {
  if (!Array.isArray(raw)) return [];
  const out: PlacedBed[] = [];
  for (const item of raw) {
    if (out.length >= MAX_PLACED_BEDS) break;
    if (!item || typeof item !== 'object') continue;
    const { kind, id, x, y, size } = item as Partial<PlacedBed>;
    if (kind !== 'paw' && kind !== 'tray' && kind !== 'unity-pet-bed' && !(kind === 'unity-room-bed' && hasDevRoomBed)) continue;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    // Do not admit IDs belonging to other furniture or duplicate leases.
    if (id !== undefined && id !== kind && (typeof id !== 'string' ||
      !id.startsWith(kind + ':') || !/^[1-9]\d{0,14}$/.test(id.slice(kind.length + 1)))) continue;
    const instanceId = id ?? kind;
    if (out.some((b) => bedInstanceId(b) === instanceId)) continue;
    out.push({ kind, ...(instanceId === kind ? {} : { id: instanceId }), x: Math.round(x), y: Math.round(y), ...optSize(size), ...sanitizePlacementTuning(item) });
  }
  return out;
}

export const MAX_DESK_PETS = 4;
export const WEAR_SLOTS: readonly WearSlot[] = Object.freeze(['head', 'neck', 'body', 'held'] as const);
export type PetWear = Partial<Record<WearSlot, string>>;
export type WearArtId = 'default' | 'clover' | 'sakura' | 'fireworks' | 'stars' | 'paw' | 'snowflake' | 'stripes' | 'polka' | 'newyear';
export const MIN_WEAR_ART_SCALE = 0.4;
export const MAX_WEAR_ART_SCALE = 1.8;
export const DEFAULT_WEAR_ART_SCALE = 1.0;
export const MAX_WEAR_ART_OFFSET = 50;
export const MAX_WEAR_CUSTOM_TEXT_LEN = 16;

export interface WearStyle {
  color?: string;
  accentColor?: string;
  art?: WearArtId;
  artScale?: number;
  artX?: number;
  artY?: number;
  artImages?: Record<string, string>;
  customText?: string;
}

export function clampWearArtScale(value: unknown): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  if (!Number.isFinite(n)) return DEFAULT_WEAR_ART_SCALE;
  return Number(Math.min(MAX_WEAR_ART_SCALE, Math.max(MIN_WEAR_ART_SCALE, n)).toFixed(2));
}

export function sanitizeWearCustomText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_WEAR_CUSTOM_TEXT_LEN);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function clampWearArtOffset(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(MAX_WEAR_ART_OFFSET, Math.max(-MAX_WEAR_ART_OFFSET, Math.round(value)));
}
export type PetWearStyles = Partial<Record<WearSlot, WearStyle>>;
export const WEAR_COLOR_PRESETS: ReadonlyArray<{ name: string; hex: string }> = Object.freeze([
  { name: 'Crimson', hex: '#d9383a' },
  { name: 'Sakura', hex: '#f28ab2' },
  { name: 'Tangerine', hex: '#f97316' },
  { name: 'Gold', hex: '#eab308' },
  { name: 'Mint', hex: '#34d399' },
  { name: 'Sky', hex: '#38bdf8' },
  { name: 'Violet', hex: '#8b5cf6' },
  { name: 'Cream', hex: '#faf3e6' },
  { name: 'Midnight', hex: '#262b3d' },
]);
export const WEAR_ACCENT_PRESETS: ReadonlyArray<{ name: string; hex: string }> = Object.freeze([
  { name: 'Snow', hex: '#faf6f0' },
  { name: 'Gold', hex: '#f2c14e' },
  { name: 'Sakura', hex: '#ff8fb1' },
  { name: 'Crimson', hex: '#df3b44' },
  { name: 'Mint', hex: '#6ee7b7' },
  { name: 'Ink', hex: '#232838' },
]);
export const WEAR_ART_PRESETS: ReadonlyArray<{ id: WearArtId; label: string }> = Object.freeze([
  { id: 'default', label: 'Original' },
  { id: 'clover', label: 'Clover' },
  { id: 'sakura', label: 'Sakura' },
  { id: 'fireworks', label: 'Fireworks' },
  { id: 'stars', label: 'Stars' },
  { id: 'paw', label: 'Paw' },
  { id: 'snowflake', label: 'Snow' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'polka', label: 'Dots' },
  { id: 'newyear', label: 'Text' },
]);
export function isValidWearArt(v: unknown): v is WearArtId {
  return typeof v === 'string' && WEAR_ART_PRESETS.some((p) => p.id === v);
}
/**
 * A placed item. `y` is the floor line under it. A stacked item also has `on` (the support's id) and
 * `dx` (offset of its centre from the support's centre, px at scale 1 of the support); its x/y then mirror
 * where it is (support x + dx * scale * supportSize, support floor line) so dropping `on` lands it on the floor right below.
 */
export type PropFacing = 'front' | 'left' | 'right';
export type BoxTextureId = 'kraft' | 'pastel-pink' | 'mint' | 'dark-crate' | 'wood-crate';
export const BOX_TEXTURE_PRESETS: ReadonlyArray<{ id: BoxTextureId; label: string; color: string }> = Object.freeze([
  { id: 'kraft', label: 'Kraft', color: '#c68b59' },
  { id: 'pastel-pink', label: 'Sakura', color: '#f4b8c8' },
  { id: 'mint', label: 'Mint', color: '#a7dfc8' },
  { id: 'dark-crate', label: 'Dark', color: '#3d424e' },
  { id: 'wood-crate', label: 'Wood', color: '#b57f4b' },
]);
export const BOX_LABEL_COLOR_PRESETS: ReadonlyArray<{ name: string; hex: string }> = Object.freeze([
  { name: 'Orange', hex: '#f97316' },
  { name: 'Sakura', hex: '#e84f7a' },
  { name: 'Sky', hex: '#38bdf8' },
  { name: 'Mint', hex: '#10b981' },
  { name: 'Purple', hex: '#a855f7' },
  { name: 'Ink', hex: '#1f2937' },
]);
export function isValidBoxTexture(v: unknown): v is BoxTextureId {
  return typeof v === 'string' && BOX_TEXTURE_PRESETS.some((p) => p.id === v);
}

export type TreePotStyle = 'ceramic' | 'wood' | 'none';
export type TreeTopperStyle = 'star' | 'bow' | 'none';
export type TreePaletteId = 'pastel' | 'classic' | 'mikan' | 'frost';
export type TreeVfxId = 'none' | 'snow' | 'sparkles' | 'fireflies' | 'aurora' | 'confetti';
export type CustomTreeOrnamentKind = 'bauble' | 'mikan' | 'bow' | 'bells' | 'light' | 'star';

export interface CustomTreeOrnament {
  id: string;
  kind: CustomTreeOrnamentKind;
  height: number;
  angleDeg: number;
  scale?: number;
  color?: string;
}

export interface TreeDecorConfig {
  pot?: TreePotStyle;
  potColor?: string;
  topper?: TreeTopperStyle;
  baubles?: boolean;
  lights?: boolean;
  lightsOn?: boolean;
  garland?: boolean;
  bows?: boolean;
  bells?: boolean;
  gifts?: boolean;
  palette?: TreePaletteId;
  vfx?: TreeVfxId;
  customOrnaments?: CustomTreeOrnament[];
}

export const DEFAULT_TREE_DECOR_CONFIG: Readonly<TreeDecorConfig> = Object.freeze({
  pot: 'ceramic',
  potColor: '#faf2ea',
  topper: 'star',
  baubles: true,
  lights: true,
  lightsOn: true,
  garland: true,
  bows: true,
  bells: true,
  gifts: true,
  palette: 'pastel',
  vfx: 'none',
});

export const TREE_VFX_PRESETS: ReadonlyArray<{ id: TreeVfxId; label: string }> = Object.freeze([
  { id: 'none', label: 'Off' },
  { id: 'snow', label: 'Snowfall' },
  { id: 'sparkles', label: 'Sparkles' },
  { id: 'fireflies', label: 'Fireflies' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'confetti', label: 'Confetti' },
]);

export const TREE_PALETTE_PRESETS: Readonly<Record<TreePaletteId, { label: string; colors: readonly [string, string, string] }>> = Object.freeze({
  pastel: { label: 'Pastel', colors: ['#f48fb1', '#f7d560', '#faf3e6'] as const },
  classic: { label: 'Classic', colors: ['#e04f5f', '#f5c451', '#faf3e6'] as const },
  mikan: { label: 'Mikan', colors: ['#f97316', '#f2c14e', '#ef4444'] as const },
  frost: { label: 'Frost', colors: ['#7dd3fc', '#c4b5fd', '#ffffff'] as const },
});

export const TREE_POT_COLOR_PRESETS: ReadonlyArray<{ name: string; hex: string }> = Object.freeze([
  { name: 'Cream', hex: '#faf2ea' },
  { name: 'Blush', hex: '#f8d0da' },
  { name: 'Sage', hex: '#b8d8be' },
  { name: 'Terracotta', hex: '#d48266' },
  { name: 'Sky', hex: '#cbe7f8' },
]);

const VALID_ORNAMENT_KINDS = new Set<CustomTreeOrnamentKind>(['bauble', 'mikan', 'bow', 'bells', 'light', 'star']);
const VALID_TREE_VFX = new Set<TreeVfxId>(['none', 'snow', 'sparkles', 'fireflies', 'aurora', 'confetti']);

export function sanitizeTreeDecorConfig(raw: unknown): TreeDecorConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Partial<TreeDecorConfig>;
  const out: TreeDecorConfig = {};
  let hasAny = false;

  if (r.pot === 'ceramic' || r.pot === 'wood' || r.pot === 'none') {
    out.pot = r.pot;
    hasAny = true;
  }
  const potColor = sanitizeHexColor(r.potColor);
  if (potColor) {
    out.potColor = potColor;
    hasAny = true;
  }
  if (r.topper === 'star' || r.topper === 'bow' || r.topper === 'none') {
    out.topper = r.topper;
    hasAny = true;
  }
  for (const key of ['baubles', 'lights', 'lightsOn', 'garland', 'bows', 'bells', 'gifts'] as const) {
    if (typeof r[key] === 'boolean') {
      out[key] = r[key];
      hasAny = true;
    }
  }
  if (r.palette === 'pastel' || r.palette === 'classic' || r.palette === 'mikan' || r.palette === 'frost') {
    out.palette = r.palette;
    hasAny = true;
  }
  if (typeof r.vfx === 'string' && VALID_TREE_VFX.has(r.vfx as TreeVfxId)) {
    out.vfx = r.vfx as TreeVfxId;
    hasAny = true;
  }
  if (Array.isArray(r.customOrnaments)) {
    const cleaned: CustomTreeOrnament[] = [];
    for (const item of r.customOrnaments) {
      if (!item || typeof item !== 'object') continue;
      const o = item as Partial<CustomTreeOrnament>;
      if (typeof o.id !== 'string' || !o.id.trim() || !VALID_ORNAMENT_KINDS.has(o.kind as CustomTreeOrnamentKind)) continue;
      if (cleaned.some((c) => c.id === o.id)) continue;
      const height = typeof o.height === 'number' && Number.isFinite(o.height)
        ? Number(Math.min(0.92, Math.max(0.15, o.height)).toFixed(3))
        : 0.5;
      const angleDeg = typeof o.angleDeg === 'number' && Number.isFinite(o.angleDeg)
        ? Math.round(Math.min(180, Math.max(-180, o.angleDeg)))
        : 0;
      const scale = typeof o.scale === 'number' && Number.isFinite(o.scale)
        ? Number(Math.min(1.8, Math.max(0.5, o.scale)).toFixed(2))
        : undefined;
      const color = sanitizeHexColor(o.color);
      cleaned.push({
        id: o.id.trim().slice(0, 32),
        kind: o.kind as CustomTreeOrnamentKind,
        height,
        angleDeg,
        ...(scale !== undefined && Math.abs(scale - 1) > 0.001 ? { scale } : {}),
        ...(color ? { color } : {}),
      });
      if (cleaned.length >= 24) break;
    }
    if (cleaned.length > 0) {
      out.customOrnaments = cleaned;
      hasAny = true;
    }
  }

  return hasAny ? out : undefined;
}

export interface PlacedProp extends ItemPlacementTuning {
  id: string;
  x: number;
  y: number;
  on?: string;
  dx?: number;
  locked?: boolean;
  /** Floating radio is a user placement, not a floor/surface attachment. */
  hovering?: boolean;
  size?: number;
  capColor?: string;
  switchColor?: string;
  soundProfile?: KeycapSoundProfileId;
  facing?: PropFacing;
  rotation?: number;
  boxClosed?: boolean;
  boxLabelText?: string;
  boxLabelColor?: string;
  boxTexture?: BoxTextureId;
  treeDecor?: TreeDecorConfig;
}
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export function normalizePropRotation(value: unknown): number {
  return finite(value) ? (Math.round(value) % 360 + 360) % 360 : 0;
}
const optPropMeta = (p: Partial<PlacedProp>) => {
  const capColor = sanitizeHexColor(p.capColor);
  const switchColor = sanitizeHexColor(p.switchColor);
  const soundProfile = isValidKeycapSoundProfile(p.soundProfile) ? p.soundProfile : undefined;
  const facing = p.facing === 'front' || p.facing === 'left' || p.facing === 'right' ? p.facing : undefined;
  const boxClosed = p.boxClosed === true ? true : undefined;
  const boxLabelText = typeof p.boxLabelText === 'string' ? p.boxLabelText.trim().slice(0, 24) : undefined;
  const boxLabelColor = sanitizeHexColor(p.boxLabelColor);
  const boxTexture = isValidBoxTexture(p.boxTexture) ? p.boxTexture : undefined;
  const treeDecor = sanitizeTreeDecorConfig(p.treeDecor);
  return {
    ...(capColor ? { capColor } : {}),
    ...(switchColor ? { switchColor } : {}),
    ...(soundProfile ? { soundProfile } : {}),
    ...(facing ? { facing } : {}),
    ...sanitizePlacementTuning(p),
    ...(boxClosed ? { boxClosed } : {}),
    ...(boxLabelText ? { boxLabelText } : {}),
    ...(boxLabelColor ? { boxLabelColor } : {}),
    ...(boxTexture ? { boxTexture } : {}),
    ...(treeDecor ? { treeDecor } : {}),
  };
};
/**
 * Cleans persisted placements: known placeable ids, one each, finite numbers. Stacking (one level only):
 * the support must be placed, unstacked and have a `surface`; the item must be stackable, fit the surface
 * width and not overlap an earlier item on it. Otherwise `on` is dropped and the item lands on the floor.
 */
export function sanitizeProps(raw: unknown): PlacedProp[] {
  if (!Array.isArray(raw)) return [];
  const listed: (Omit<PlacedProp, 'x' | 'y'> & { x?: number; y?: number })[] = [];
  for (const p of raw) {
    if (!p || typeof p !== 'object' || getPetItem(p.id)?.group !== 'place' || listed.some((v) => v.id === p.id)) continue;
    const hasXY = finite(p.x) && finite(p.y);
    const hovering = isBoomboxPropId(p.id) && p.hovering === true;
    const on = !hovering && typeof p.on === 'string' && p.on !== p.id ? p.on : undefined;
    if (!hasXY && !on) continue;
    listed.push({
      id: p.id,
      ...(hasXY ? { x: p.x, y: p.y } : {}),
      ...(on ? { on, dx: finite(p.dx) ? p.dx : 0 } : {}),
      ...(p.locked === true ? { locked: true } : {}),
      ...(hovering ? { hovering: true } : {}),
      ...optSize((p as Partial<PlacedProp>).size),
      ...optPropMeta(p as Partial<PlacedProp>),
    });
  }
  const out: PlacedProp[] = [];
  const used = new Map<string, [number, number][]>();
  for (const p of listed) {
    const extraObj = { ...(p.size !== undefined ? { size: p.size } : {}), ...(p.locked ? { locked: true } : {}), ...(p.hovering ? { hovering: true } : {}), ...optPropMeta(p) };
    const support = p.on ? listed.find((s) => s.id === p.on && !s.on && !s.hovering && finite(s.x) && finite(s.y)) : undefined;
    const roomInM = support ? stackSupportRoom(p, support) : null;
    if (p.on && support && roomInM !== null) {
      const supportSize = support.size ?? 1;
      // dx is integer pixels at the support's scale. Limit rounding to the actual fit interval.
      const half = stackFootprintHalfW(p) * ITEM_PX_PER_UNIT / supportSize;
      const room = Math.floor(roomInM * ITEM_PX_PER_UNIT + 1e-8);
      if (room >= 0) {
        const dx = Math.min(room, Math.max(-room, Math.round(p.dx ?? 0)));
        const spans = used.get(support.id) ?? [];
        if (spans.every(([a, b]) => dx + half <= a || dx - half >= b)) {
          used.set(support.id, [...spans, [dx - half, dx + half]]);
          const centerX = (getItemSurface(support.id)?.centerX ?? 0) * Math.cos((support.rotation ?? 0) * Math.PI / 180);
          out.push({ id: p.id, x: Math.round(finite(p.x) ? p.x : support.x! + (dx + centerX * ITEM_PX_PER_UNIT) * supportSize), y: Math.round(support.y!), on: support.id, dx, ...extraObj });
          continue;
        }
      }
    }
    const x = finite(p.x) ? p.x : support?.x;
    const y = finite(p.y) ? p.y : support?.y;
    if (finite(x) && finite(y)) out.push({ id: p.id, x: Math.round(x), y: Math.round(y), ...extraObj });
  }
  return out;
}
export function sanitizeWear(raw: unknown, kind?: PetKind): PetWear {
  const out: PetWear = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const slot of WEAR_SLOTS) {
    const id = (raw as PetWear)[slot];
    const item = getPetItem(id);
    if (item?.group === 'wear' && item.behaviour === slot && (!kind || canWearPetItem(kind, id))) out[slot] = id;
  }
  return out;
}
export function sanitizeWearStyles(raw: unknown): PetWearStyles | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: PetWearStyles = {};
  let hasAny = false;
  for (const slot of WEAR_SLOTS) {
    const entry = (raw as PetWearStyles)[slot];
    if (!entry || typeof entry !== 'object') continue;
    const color = sanitizeHexColor(entry.color);
    const accentColor = sanitizeHexColor(entry.accentColor);
    const art = isValidWearArt(entry.art) && entry.art !== 'default' ? entry.art : undefined;
    const clampedScale = entry.artScale !== undefined ? clampWearArtScale(entry.artScale) : DEFAULT_WEAR_ART_SCALE;
    const artScale = Math.abs(clampedScale - DEFAULT_WEAR_ART_SCALE) > 0.001 ? clampedScale : undefined;
    const artX = clampWearArtOffset(entry.artX);
    const artY = clampWearArtOffset(entry.artY);
    const artImages = Object.fromEntries(Object.entries(entry.artImages ?? {}).filter(([id, image]) =>
      isCustomizableWearId(id) && getPetItem(id)?.behaviour === slot && isWearTexture(image),
    ));
    const customText = sanitizeWearCustomText(entry.customText);
    if (color || accentColor || art || artScale !== undefined || artX || artY || customText || Object.keys(artImages).length) {
      out[slot] = {
        ...(color ? { color } : {}),
        ...(accentColor ? { accentColor } : {}),
        ...(art ? { art } : {}),
        ...(artScale !== undefined ? { artScale } : {}),
        ...(artX ? { artX } : {}),
        ...(artY ? { artY } : {}),
        ...(Object.keys(artImages).length ? { artImages } : {}),
        ...(customText ? { customText } : {}),
      };
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}
export interface DeskPetEntry { id: string; kind: PetKind; wear?: PetWear; wearStyles?: PetWearStyles; size?: number }
const DEFAULT_PETS: DeskPetEntry[] = [{ id: 'pet-1', kind: 'little-vivi' }];

/** Drop malformed entries and repeated ids, retaining list order and duplicate kinds. */
export function sanitizePets(raw: unknown, legacyKind?: unknown): DeskPetEntry[] {
  if (!Array.isArray(raw)) return [{ id: 'pet-1', kind: isAvailablePetKind(legacyKind) ? legacyKind : 'little-vivi' }];
  const pets: DeskPetEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { id, kind, size } = item as Partial<DeskPetEntry>;
    if (typeof id !== 'string' || !id.trim() || id.length > 32) continue;
    if (!isAvailablePetKind(kind)) continue;
    if (pets.some((pet) => pet.id === id)) continue;
    const wearStyles = sanitizeWearStyles(item.wearStyles);
    pets.push({
      id,
      kind,
      ...(item.wear ? { wear: sanitizeWear(item.wear, kind) } : {}),
      ...(wearStyles ? { wearStyles } : {}),
      ...optSize(size),
    });
    if (pets.length === MAX_DESK_PETS) break;
  }
  return pets.length ? pets : [{ id: 'pet-1', kind: raw.length && isAvailablePetKind(legacyKind) ? legacyKind : 'little-vivi' }];
}

export function newDeskPetEntry(pets: readonly DeskPetEntry[], kind: PetKind): DeskPetEntry {
  let n = 1;
  while (pets.some((pet) => pet.id === `pet-${n}`)) n++;
  return { id: `pet-${n}`, kind };
}

export interface DeskPetSettings {
  pets: DeskPetEntry[];
  /** @deprecated Read by the storage migration only. Never emitted by the sanitizer. */
  petKind?: PetKind;
  enabled: boolean;
  perchOnWindows: boolean;
  followCursor: boolean;
  quiet: boolean;
  petsPlayTogether: boolean;
  rested: boolean;
  scale: number;
  /** Toy size multiplier on top of the cat scale. */
  toySize: number;
  /** Lighting multiplier for the cat render (1 = default). */
  brightness: number;
  /** Pet sound effects on/off. Absent = DEFAULT_SOUNDS_ON (only stored once the owner changes it). */
  sounds?: boolean;
  /** Sound effects volume 0..1. Absent = DEFAULT_SOUND_VOLUME. */
  soundVolume?: number;
  nextTreatAtMs?: number;
  /** Beds placed on the desktop (at most one of each kind). */
  beds?: PlacedBed[];
  bedSizes?: Partial<Record<BedKind, number>>;
  props?: PlacedProp[];
  /** Tray feeding timestamps, shared across pets and persisted across reloads. */
  nextPropFeedAtMs?: Record<string, number>;
  /** N1 energy and hunger on/off. Absent = on (only stored once the owner changes it). Off freezes them. */
  needs?: boolean;
  /** N1: each pet's energy/fullness and when they were saved (the layer applies the capped offline gap). */
  petNeeds?: Record<string, PetNeedsSnapshot>;
}

export interface PetNeedsSnapshot { energy: number; fullness: number; atMs: number }
/** Cleans persisted needs: ids of current pets only, values clamped to 0..1, a finite positive timestamp. */
export function sanitizePetNeeds(raw: unknown, pets: readonly DeskPetEntry[]): Record<string, PetNeedsSnapshot> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, PetNeedsSnapshot> = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!pets.some((pet) => pet.id === id) || !v || typeof v !== 'object') continue;
    const { energy, fullness, atMs } = v as Partial<PetNeedsSnapshot>;
    if (!finite(energy) || !finite(fullness) || !finite(atMs) || atMs <= 0) continue;
    out[id] = { energy: Math.min(1, Math.max(0, energy)), fullness: Math.min(1, Math.max(0, fullness)), atMs: Math.round(atMs) };
  }
  return out;
}

export const DEFAULT_DESK_PET_SETTINGS: Readonly<DeskPetSettings> = Object.freeze({
  pets: Object.freeze(DEFAULT_PETS.map((pet) => Object.freeze(pet))) as unknown as DeskPetEntry[],
  enabled: true,
  perchOnWindows: true,
  followCursor: true,
  quiet: false,
  petsPlayTogether: true,
  rested: false,
  scale: DEFAULT_DESK_PET_SCALE,
  toySize: DEFAULT_TOY_SIZE,
  brightness: DEFAULT_BRIGHTNESS,
  beds: Object.freeze([]) as unknown as PlacedBed[],
});

const listeners = new Set<(settings: DeskPetSettings) => void>();
const CHANGE_EVENT = 'lifequest:deskpet-settings-change';

/** Clamps a desk pet scale value to `[MIN_DESK_PET_SCALE, MAX_DESK_PET_SCALE]`, falling back to default. */
export function clampDeskPetScale(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_DESK_PET_SCALE;
  }
  const clamped = Math.min(MAX_DESK_PET_SCALE, Math.max(MIN_DESK_PET_SCALE, raw));
  return Math.round(clamped * 100) / 100;
}

/** Clamps the toy size multiplier to `[MIN_TOY_SIZE, MAX_TOY_SIZE]`, falling back to default. */
export function clampToySize(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_TOY_SIZE;
  const clamped = Math.min(MAX_TOY_SIZE, Math.max(MIN_TOY_SIZE, raw));
  return Math.round(clamped * 100) / 100;
}

/** Clamps the render brightness to `[MIN_BRIGHTNESS, MAX_BRIGHTNESS]`, falling back to default. */
export function clampBrightness(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_BRIGHTNESS;
  const clamped = Math.min(MAX_BRIGHTNESS, Math.max(MIN_BRIGHTNESS, raw));
  return Math.round(clamped * 100) / 100;
}

/** Clamps the sound volume to `[0, 1]`, falling back to the default. */
export function clampSoundVolume(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_SOUND_VOLUME;
  return Math.round(Math.min(1, Math.max(0, raw)) * 100) / 100;
}

function sanitizeSettings(raw: unknown): DeskPetSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_DESK_PET_SETTINGS };
  }
  const obj = raw as Partial<Record<keyof DeskPetSettings, unknown>>;
  const bedSizes = obj.bedSizes && typeof obj.bedSizes === 'object'
    ? obj.bedSizes as Partial<Record<BedKind, unknown>> : undefined;
  const clean: DeskPetSettings = {
    pets: sanitizePets(obj.pets, obj.petKind),
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_DESK_PET_SETTINGS.enabled,
    perchOnWindows:
      typeof obj.perchOnWindows === 'boolean'
        ? obj.perchOnWindows
        : DEFAULT_DESK_PET_SETTINGS.perchOnWindows,
    followCursor:
      typeof obj.followCursor === 'boolean'
        ? obj.followCursor
        : DEFAULT_DESK_PET_SETTINGS.followCursor,
    petsPlayTogether: typeof obj.petsPlayTogether === 'boolean' ? obj.petsPlayTogether : true,
    quiet: typeof obj.quiet === 'boolean' ? obj.quiet : DEFAULT_DESK_PET_SETTINGS.quiet,
    rested: typeof obj.rested === 'boolean' ? obj.rested : DEFAULT_DESK_PET_SETTINGS.rested,
    scale: clampDeskPetScale(obj.scale),
    toySize: clampToySize(obj.toySize),
    brightness: clampBrightness(obj.brightness),
    beds: sanitizeBeds(obj.beds),
    ...(bedSizes ? { bedSizes: {
      paw: typeof bedSizes.paw === 'number' ? clampObjectSize(bedSizes.paw) : undefined,
      tray: typeof bedSizes.tray === 'number' ? clampObjectSize(bedSizes.tray) : undefined,
      'unity-pet-bed': typeof bedSizes['unity-pet-bed'] === 'number' ? clampObjectSize(bedSizes['unity-pet-bed']) : undefined,
      'unity-room-bed': hasDevRoomBed && typeof bedSizes['unity-room-bed'] === 'number' ? clampObjectSize(bedSizes['unity-room-bed']) : undefined,
    } } : {}),
    ...(obj.props !== undefined ? { props: sanitizeProps(obj.props) } : {}),
    ...(typeof obj.sounds === 'boolean' ? { sounds: obj.sounds } : {}),
    ...(obj.soundVolume !== undefined ? { soundVolume: clampSoundVolume(obj.soundVolume) } : {}),
    ...(typeof obj.needs === 'boolean' ? { needs: obj.needs } : {}),
  };
  const petNeeds = sanitizePetNeeds(obj.petNeeds, clean.pets);
  if (petNeeds) clean.petNeeds = petNeeds;
  if (typeof obj.nextTreatAtMs === 'number' && Number.isFinite(obj.nextTreatAtMs) && obj.nextTreatAtMs > 0) {
    clean.nextTreatAtMs = Math.round(obj.nextTreatAtMs);
  }
  if (obj.nextPropFeedAtMs && typeof obj.nextPropFeedAtMs === 'object') {
    clean.nextPropFeedAtMs = Object.fromEntries(Object.entries(obj.nextPropFeedAtMs).filter(([id, time]) =>
      getPetItem(id)?.behaviour === 'sniff' && typeof time === 'number' && Number.isFinite(time) && time > 0));
  }
  return clean;
}

/** Returns milliseconds remaining before the next fish treat is ready (0 when ready). */
export function getTreatCooldownRemainingMs(settings: Pick<DeskPetSettings, 'nextTreatAtMs'>, nowMs: number = Date.now()): number {
  const target = settings.nextTreatAtMs;
  if (typeof target !== 'number' || !Number.isFinite(target) || target <= 0) return 0;
  return Math.max(0, target - nowMs);
}

/** Returns true when a fish treat can be given at `nowMs`. */
export function canUseTreat(settings: Pick<DeskPetSettings, 'nextTreatAtMs'>, nowMs: number = Date.now()): boolean {
  return getTreatCooldownRemainingMs(settings, nowMs) <= 0;
}

/** Formats remaining treat cooldown as `m:ss` (e.g. `9:42`). */
export function formatTreatCooldown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/**
 * Checks the persisted treat limit and, if allowed, records the next ready timestamp
 * in desk-pet settings storage.
 */
export function tryConsumeTreat(nowMs: number = Date.now()): {
  ok: boolean;
  settings: DeskPetSettings;
  remainingMs: number;
} {
  const current = readDeskPetSettings();
  const remainingMs = getTreatCooldownRemainingMs(current, nowMs);
  if (remainingMs > 0) {
    return { ok: false, settings: current, remainingMs };
  }
  const next = writeDeskPetSettings({
    ...current,
    nextTreatAtMs: Math.round(nowMs + TREAT_COOLDOWN_MS),
  });
  return { ok: true, settings: next, remainingMs: TREAT_COOLDOWN_MS };
}

/** Reads desk pet settings from localStorage, returning defaults on missing/corrupt/blocked storage. */
export function readDeskPetSettings(): DeskPetSettings {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_DESK_PET_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(DESK_PET_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_DESK_PET_SETTINGS };
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_DESK_PET_SETTINGS };
  }
}

/** Persists desk pet settings to localStorage and notifies in-page subscribers. */
export function writeDeskPetSettings(next: DeskPetSettings): DeskPetSettings {
  const clean = sanitizeSettings(next);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DESK_PET_SETTINGS_KEY, JSON.stringify(clean));
    } catch {
      // Storage quota or privacy mode errors must never break the overlay.
    }
    try {
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: clean }));
    } catch {
      // Ignore environments without CustomEvent.
    }
  }
  listeners.forEach((listener) => listener(clean));
  return clean;
}

/** Merges a partial patch into stored desk pet settings and persists it. */
export function updateDeskPetSettings(patch: Partial<DeskPetSettings>): DeskPetSettings {
  const merged = { ...readDeskPetSettings(), ...patch };
  return writeDeskPetSettings(merged);
}

/** React hook keeping component state synchronized with stored desk pet settings. */
export function useDeskPetSettings() {
  const [settings, setSettingsState] = React.useState<DeskPetSettings>(() =>
    readDeskPetSettings(),
  );

  React.useEffect(() => {
    const sync = (next?: DeskPetSettings) => {
      setSettingsState(next ? sanitizeSettings(next) : readDeskPetSettings());
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === DESK_PET_SETTINGS_KEY) sync();
    };
    const onCustom = (event: Event) => {
      const detail = (event as CustomEvent<DeskPetSettings>).detail;
      sync(detail);
    };
    listeners.add(sync);
    window.addEventListener('storage', onStorage);
    window.addEventListener(CHANGE_EVENT, onCustom);
    return () => {
      listeners.delete(sync);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(CHANGE_EVENT, onCustom);
    };
  }, []);

  const updateSettings = React.useCallback((patch: Partial<DeskPetSettings>) => {
    const next = updateDeskPetSettings(patch);
    setSettingsState(next);
    return next;
  }, []);

  const setSettings = React.useCallback((next: DeskPetSettings) => {
    const saved = writeDeskPetSettings(next);
    setSettingsState(saved);
    return saved;
  }, []);

  return { settings, updateSettings, setSettings };
}
