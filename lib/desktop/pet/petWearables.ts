import * as THREE from 'three';
import { canWearPetItem } from './petItems';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { baseItemId, getPetItem, type WearSlot } from './petItems';
import type { PetKind } from './petKinds';
import { clampWearArtOffset, clampWearArtScale, type WearArtId, type WearStyle } from './settings';
import { loadWearTexture } from './wearTexture';

type UnityWearFinish = { dye: number; pattern: number };
export interface WearFit {
  bone: string;
  position: [number, number, number];
  quaternion: [number, number, number, number];
  scale: number;
  unityFinish?: UnityWearFinish;
  boneUnitsPerActorUnit?: number;
}
/** Conservative bone-local defaults until I3 supplies measured per-kind fits. No camera/hitbox changes. */
export const DEFAULT_WEAR_FITS: Record<WearSlot, WearFit> = {
  head: { bone: 'head', position: [0, .38, 0], quaternion: [0, 0, 0, 1], scale: .75 },
  neck: { bone: 'neck', position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: .3 },
  body: { bone: 'spine', position: [.12, 0, 0], quaternion: [0, 0, 0, 1], scale: .3 },
  held: { bone: 'spine', position: [0, .3, 0], quaternion: [0, 0, 0, 1], scale: .45 },
};
/**
 * Clips during which the `held` wearable (the parasol) is faded out: in these it swings 22-55 px into the
 * floor and out of the pet canvas (REPORT-I3). Not the carry clip `held`, which is unrelated to the slot.
 */
export const HIDE_HELD_WEAR_CLIPS: ReadonlySet<string> = new Set(['flop', 'social_play_roll']);
/** Fade time out and back in, so the parasol never pops. */
export const WEAR_FADE_SEC = 0.12;
/** Target opacity of the held-slot wearable for a clip (0 = hidden). */
export function heldWearTargetOpacity(clip: string): 0 | 1 { return HIDE_HELD_WEAR_CLIPS.has(clip) ? 0 : 1; }
/** Moves an opacity linearly toward its target so a full fade takes `fadeSec`. */
export function stepWearFade(current: number, target: number, dt: number, fadeSec: number = WEAR_FADE_SEC): number {
  if (!(dt > 0)) return current;
  const step = dt / fadeSec;
  return target > current ? Math.min(target, current + step) : Math.max(target, current - step);
}
/** Applies a fade level to one attached wearable (its cloned materials are owned per pet, so this is safe). */
function applyWearOpacity(root: THREE.Object3D, opacity: number): void {
  root.visible = opacity > 0;
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const base = (mat.userData.wearFadeBase ??= { opacity: mat.opacity, transparent: mat.transparent }) as { opacity: number; transparent: boolean };
      const transparent = opacity < 1 || base.transparent;
      if (mat.transparent !== transparent) { mat.transparent = transparent; mat.needsUpdate = true; }
      mat.opacity = base.opacity * opacity;
    }
  });
}

function drawArtMotif(
  ctx: CanvasRenderingContext2D,
  art: WearArtId,
  cx: number,
  cy: number,
  size: number,
  accent: string,
  secondary: string,
  customText?: string,
  haloColor?: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (art === 'clover') {
    ctx.fillStyle = accent;
    const r = size * 0.25;
    for (const [dx, dy] of [[-r * 0.72, -r * 0.72], [r * 0.72, -r * 0.72], [-r * 0.72, r * 0.72], [r * 0.72, r * 0.72]]) {
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(2, size * 0.08);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, r * 0.4);
    ctx.quadraticCurveTo(size * 0.08, size * 0.38, size * 0.2, size * 0.48);
    ctx.stroke();
  } else if (art === 'sakura') {
    ctx.fillStyle = accent;
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / 5);
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.08);
      ctx.quadraticCurveTo(size * 0.2, -size * 0.22, size * 0.08, -size * 0.42);
      ctx.lineTo(0, -size * 0.34);
      ctx.lineTo(-size * 0.08, -size * 0.42);
      ctx.quadraticCurveTo(-size * 0.2, -size * 0.22, 0, -size * 0.08);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (art === 'stars') {
    ctx.fillStyle = accent;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI) / 5 - Math.PI / 2;
      const r = k % 2 === 0 ? size * 0.45 : size * 0.2;
      if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  } else if (art === 'fireworks') {
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      ctx.strokeStyle = i % 2 === 0 ? accent : secondary;
      ctx.lineWidth = Math.max(2, size * 0.055);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * size * 0.12, Math.sin(a) * size * 0.12);
      ctx.lineTo(Math.cos(a) * size * 0.44, Math.sin(a) * size * 0.44);
      ctx.stroke();
      ctx.fillStyle = i % 2 === 0 ? secondary : accent;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * size * 0.48, Math.sin(a) * size * 0.48, size * 0.055, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (art === 'paw') {
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.ellipse(0, size * 0.12, size * 0.24, size * 0.19, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const [tx, ty] of [[-0.26, -0.1], [-0.09, -0.22], [0.09, -0.22], [0.26, -0.1]]) {
      ctx.beginPath();
      ctx.arc(tx * size, ty * size, size * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (art === 'snowflake') {
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(2, size * 0.06);
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -size * 0.44);
      ctx.moveTo(0, -size * 0.24);
      ctx.lineTo(-size * 0.12, -size * 0.34);
      ctx.moveTo(0, -size * 0.24);
      ctx.lineTo(size * 0.12, -size * 0.34);
      ctx.stroke();
      ctx.restore();
    }
  } else if (art === 'newyear') {
    const text = customText?.trim() || '2026';
    const lenScale = text.length <= 4 ? 1 : Math.max(0.45, 4 / text.length);
    const fontPx = Math.max(16, Math.round(size * 0.44 * lenScale));
    const maxW = size * 1.9;
    ctx.fillStyle = accent;
    ctx.font = `900 ${fontPx}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (haloColor) {
      ctx.strokeStyle = haloColor;
      ctx.lineWidth = Math.max(4, Math.round(fontPx * 0.22));
      ctx.lineJoin = 'round';
      ctx.strokeText(text, 0, 0, maxW);
    }
    ctx.fillText(text, 0, 0, maxW);
  }
  ctx.restore();
}

function drawRepeatingPattern(
  ctx: CanvasRenderingContext2D,
  art: WearArtId,
  size: number,
  accent: string,
  secondary: string,
  artScale: number,
  offsetX: number,
  offsetY: number,
): void {
  if (art === 'stripes') {
    const pitch = Math.max(20, Math.round(52 * artScale));
    const barH = Math.max(6, Math.round(18 * artScale));
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.45;
    for (let row = Math.floor(-offsetY / pitch); row * pitch + offsetY < size; row++) {
      ctx.fillRect(0, row * pitch + offsetY, size, barH);
    }
    ctx.globalAlpha = 1;
  } else if (art === 'polka') {
    const cell = Math.max(26, Math.round(64 * artScale));
    const radius = Math.max(4, 11 * artScale);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.72;
    const rows = Math.ceil((size - offsetY) / cell);
    const cols = Math.ceil((size - offsetX) / cell);
    for (let row = Math.floor(-offsetY / cell); row < rows; row++) {
      for (let col = Math.floor(-offsetX / cell); col < cols; col++) {
        ctx.beginPath();
        ctx.arc((row % 2 !== 0 ? col + 0.75 : col + 0.25) * cell + offsetX, (row + 0.5) * cell + offsetY, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  } else if (art === 'sakura' || art === 'stars' || art === 'snowflake' || art === 'fireworks') {
    const cell = Math.max(54, Math.round(128 * artScale));
    const motifSz = Math.max(16, Math.round(40 * artScale));
    ctx.globalAlpha = 0.55;
    const rows = Math.ceil((size - offsetY) / cell);
    const cols = Math.ceil((size - offsetX) / cell);
    for (let row = Math.floor(-offsetY / cell); row < rows; row++) {
      for (let col = Math.floor(-offsetX / cell); col < cols; col++) {
        const cx = (row % 2 !== 0 ? col + 0.75 : col + 0.25) * cell + offsetX;
        const cy = (row + 0.5) * cell + offsetY;
        drawArtMotif(ctx, art, cx, cy, motifSz, accent, secondary);
      }
    }
    ctx.globalAlpha = 1;
  }
}

function buildWearCanvasTexture(
  kind: 'scarf' | 'hat_body' | 'hat_patch',
  baseColor: string,
  accentColor: string,
  art: WearArtId,
  style?: WearStyle,
  image?: HTMLImageElement,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  const artScale = clampWearArtScale(style?.artScale);
  const offsetX = size * clampWearArtOffset(style?.artX) / 100;
  const offsetY = size * clampWearArtOffset(style?.artY) / 100;
  const centerX = size * 0.5 + offsetX;
  const trimmedText = style?.customText?.trim() || '';
  const motifSize = Math.round(152 * artScale);

  if (image) {
    const centerY = size * (kind === 'scarf' ? 0.45 : 0.52) + offsetY;
    const factor = size * 0.5 * artScale / Math.max(image.naturalWidth, image.naturalHeight);
    const width = image.naturalWidth * factor;
    const height = image.naturalHeight * factor;
    ctx.drawImage(image, centerX - width / 2, centerY - height / 2, width, height);
    if (trimmedText) {
      drawArtMotif(ctx, 'newyear', centerX, centerY + height * 0.32, motifSize, accentColor, baseColor, trimmedText, baseColor);
    }
  } else if (kind === 'scarf') {
    if (art === 'stripes' || art === 'polka') {
      drawRepeatingPattern(ctx, art, size, accentColor, '#fff6e8', artScale, offsetX, offsetY);
      if (trimmedText) {
        drawArtMotif(ctx, 'newyear', centerX, size * 0.45 + offsetY, motifSize, accentColor, '#fff6e8', trimmedText, baseColor);
      }
    } else if (art === 'newyear') {
      drawArtMotif(ctx, 'newyear', centerX, size * 0.45 + offsetY, motifSize, accentColor, '#fff6e8', trimmedText || '2026');
    } else if (art === 'default') {
      if (trimmedText) {
        drawArtMotif(ctx, 'newyear', centerX, size * 0.45 + offsetY, motifSize, accentColor, '#fff6e8', trimmedText);
      }
    } else if (trimmedText) {
      drawArtMotif(ctx, art, centerX, size * 0.36 + offsetY, Math.round(motifSize * 0.85), accentColor, '#fff6e8');
      drawArtMotif(ctx, 'newyear', centerX, size * 0.62 + offsetY, Math.round(motifSize * 0.72), accentColor, '#fff6e8', trimmedText);
    } else {
      drawArtMotif(ctx, art, centerX, size * 0.45 + offsetY, motifSize, accentColor, '#fff6e8');
    }
  } else if (kind === 'hat_patch') {
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 18;
    ctx.strokeRect(20, 20, size - 40, size - 40);
    if (trimmedText && (art === 'newyear' || art === 'default')) {
      drawArtMotif(ctx, 'newyear', centerX, size * 0.5 + offsetY, Math.round(210 * artScale), accentColor, '#d9383a', trimmedText);
    } else if (art !== 'default') {
      drawArtMotif(ctx, art === 'stripes' || art === 'polka' ? 'stars' : art, centerX, size * 0.5 + offsetY, Math.round(210 * artScale), accentColor, '#d9383a', trimmedText);
    }
  } else {
    if (trimmedText && art === 'default') {
      drawArtMotif(ctx, 'newyear', centerX, size * 0.52 + offsetY, Math.round(110 * artScale), accentColor, '#fff6e8', trimmedText);
    } else if (art !== 'default') {
      drawRepeatingPattern(ctx, art, size, accentColor, '#fff6e8', artScale, offsetX, offsetY);
      drawArtMotif(ctx, art === 'stripes' || art === 'polka' ? 'stars' : art, centerX, size * 0.52 + offsetY, Math.round(110 * artScale), accentColor, '#fff6e8', trimmedText);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const DEFAULT_BASE_BY_ITEM: Record<string, { color: string; accent: string }> = {
  'vivi-pet-clover-neckerchief': { color: '#eab4ad', accent: '#62b886' },
  'workshop-santa_hat': { color: '#d93238', accent: '#faf6f0' },
  'workshop-orange_hat': { color: '#f58220', accent: '#fff6ea' },
  'workshop-party_hat': { color: '#7c5cff', accent: '#ffd154' },
  'workshop-cozy_beanie': { color: '#e05a78', accent: '#fff4ec' },
};

const HAT_PRIMARY_MESHES = new Set(['SantaHat_Body', 'OrangeHat_Body', 'PartyHat_Cone', 'Beanie_Body']);
const HAT_ACCENT_MESHES = new Set(['SantaHat_Brim', 'SantaHat_Trim', 'OrangeHat_Band', 'OrangeHat_Trim', 'PartyHat_Brim', 'PartyHat_Trim', 'Beanie_Cuff', 'SPRING_PomPom']);

// Same neutral textile patterns and dye colors as ValleyClosetFinish in Unity.
const UNITY_DYES = ['#ffffff', '#de7188', '#63a88a', '#669fd2', '#a684d1', '#dca74f'];
const UNITY_CLOTH = {
  'vivi-pet-clover-neckerchief': 'Scarf_ClothMat',
  'workshop-santa_hat': 'SantaHat_BodyMat',
  'workshop-orange_hat': 'OrangeHat_BodyMat',
} as Record<string, string>;

function makeUnityWearPattern(pattern: number): THREE.DataTexture {
  const pixels = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const row = y % 16, col = x % 16, stripe = row < 4;
    const value = pattern === 1 ? (stripe ? 130 : row === 6 ? 210 : 255)
      : pattern === 2 ? (stripe && col < 4 ? 96 : stripe || col < 4 ? 172 : 255)
      : ((row - 8) ** 2 + (col - 8) ** 2 <= 9 ? 125 : 255);
    pixels.set([value,value,value,255], 4 * (y * 64 + x));
  }
  const texture = new THREE.DataTexture(pixels, 64, 64);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function applyWearStyle(itemId: string, root: THREE.Object3D, style?: WearStyle, image?: HTMLImageElement, unityFinish?: UnityWearFinish): void {
  const key = baseItemId(itemId);
  const defaults = DEFAULT_BASE_BY_ITEM[key];
  if (!defaults) return;
  const artScale = clampWearArtScale(style?.artScale);
  const customText = style?.customText?.trim();
  const hasCustom = Boolean(
    style &&
      (image || style.color ||
        style.accentColor ||
        (style.art && style.art !== 'default') ||
        Math.abs(artScale - 1) > 0.001 ||
        customText),
  );
  const baseColor = style?.color ?? defaults.color;
  const accentColor = style?.accentColor ?? defaults.accent;
  const art: WearArtId = style?.art ?? 'default';
  const visited = new Set<THREE.Material>();

  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial || visited.has(std)) continue;
      visited.add(std);
      const orig = (std.userData.wearOriginal ??= {
        colorHex: std.color.getHex(),
        map: std.map ?? null,
      }) as { colorHex: number; map: THREE.Texture | null };

      const prevTex = std.userData.wearCustomMap as THREE.Texture | undefined;
      if (prevTex) {
        prevTex.dispose();
        delete std.userData.wearCustomMap;
      }

      if (!hasCustom) {
        std.color.setHex(orig.colorHex);
        std.map = orig.map;
        if (unityFinish && UNITY_CLOTH[key] && std.name.startsWith(UNITY_CLOTH[key])) {
          if (unityFinish.dye > 0 && UNITY_DYES[unityFinish.dye]) std.color.set(UNITY_DYES[unityFinish.dye]);
          if ([1,2,3].includes(unityFinish.pattern)) std.map = std.userData.wearCustomMap = makeUnityWearPattern(unityFinish.pattern);
        }
        std.needsUpdate = true;
        continue;
      }

      if (key === 'vivi-pet-clover-neckerchief') {
        const tex = buildWearCanvasTexture('scarf', baseColor, accentColor, art, style, image);
        if (tex) {
          std.map = tex;
          std.userData.wearCustomMap = tex;
          std.color.set('#ffffff');
        } else {
          std.color.set(baseColor);
        }
        std.needsUpdate = true;
        continue;
      }

      if (HAT_PRIMARY_MESHES.has(mesh.name)) {
        if (image || art !== 'default' || customText) {
          const tex = buildWearCanvasTexture('hat_body', baseColor, accentColor, art, style, image);
          if (tex) {
            std.map = tex;
            std.userData.wearCustomMap = tex;
            std.color.set('#ffffff');
          } else {
            std.color.set(baseColor);
          }
        } else {
          std.map = orig.map;
          std.color.set(baseColor);
        }
        std.needsUpdate = true;
      } else if (mesh.name === 'Beanie_Patch') {
        const tex = buildWearCanvasTexture('hat_patch', '#f7e9d7', style?.accentColor ?? baseColor, art, style);
        if (tex) {
          std.map = tex;
          std.userData.wearCustomMap = tex;
          std.color.set('#ffffff');
          std.needsUpdate = true;
        }
      } else if (HAT_ACCENT_MESHES.has(mesh.name) && style?.accentColor) {
        std.color.set(style.accentColor);
        std.needsUpdate = true;
      }
    }
  });
}

export const WEAR_FIT_OVERRIDES_KEY = 'lifequest.pet-wear-fits.v1';

export function isValidWearFit(v: unknown): v is WearFit {
  if (!v || typeof v !== 'object') return false;
  const f = v as Partial<WearFit>;
  return typeof f.bone === 'string' && f.bone.length > 0
    && Array.isArray(f.position) && f.position.length === 3
    && Array.isArray(f.quaternion) && f.quaternion.length === 4
    && [...f.position, ...f.quaternion, f.scale].every((n) => typeof n === 'number' && Number.isFinite(n))
    && typeof f.scale === 'number' && f.scale > 0;
}

const fitOverrideListeners = new Set<() => void>();
let cachedFitRaw: string | null | undefined;
let cachedFitOverrides: Record<string, Record<string, WearFit>> = {};
let storageWatcherBound = false;

export function readWearFitOverrides(): Record<string, Record<string, WearFit>> {
  if (typeof window === 'undefined') return {};
  let rawStr: string | null = null;
  try { rawStr = window.localStorage.getItem(WEAR_FIT_OVERRIDES_KEY); } catch { rawStr = null; }
  if (rawStr === cachedFitRaw) return cachedFitOverrides;
  const out: Record<string, Record<string, WearFit>> = {};
  try {
    const raw = JSON.parse(rawStr ?? '{}') as Record<string, Record<string, unknown>>;
    if (raw && typeof raw === 'object') {
      for (const [kind, map] of Object.entries(raw)) {
        if (!map || typeof map !== 'object') continue;
        for (const [id, fit] of Object.entries(map)) {
          if (isValidWearFit(fit)) {
            out[kind] ??= {};
            out[kind][id] = {
              bone: fit.bone,
              position: [...fit.position] as [number, number, number],
              quaternion: [...fit.quaternion] as [number, number, number, number],
              scale: fit.scale,
            };
          }
        }
      }
    }
  } catch { /* ignore malformed storage */ }
  cachedFitRaw = rawStr;
  cachedFitOverrides = out;
  return out;
}

function notifyWearFitListeners() {
  fitOverrideListeners.forEach((fn) => fn());
}

const wearFitScope = (kind: string, petId: string) => `pet:${kind}:${petId}`;

export function getWearFitOverride(kind: string, itemId: string, petId?: string): WearFit | undefined {
  const fits = readWearFitOverrides();
  return (petId ? fits[wearFitScope(kind, petId)]?.[itemId] : undefined) ?? fits[kind]?.[itemId];
}

export function setWearFitOverride(kind: string, itemId: string, fit: WearFit | null, petId?: string): void {
  const scope = petId ? wearFitScope(kind, petId) : kind;
  const prev = readWearFitOverrides();
  const next: Record<string, Record<string, WearFit>> = {};
  for (const [k, map] of Object.entries(prev)) {
    next[k] = { ...map };
  }
  if (fit && isValidWearFit(fit)) {
    next[scope] ??= {};
    next[scope][itemId] = {
      bone: fit.bone,
      position: fit.position.map((n) => Number(n.toFixed(10))) as [number, number, number],
      quaternion: fit.quaternion.map((n) => Number(n.toFixed(10))) as [number, number, number, number],
      scale: Number(fit.scale.toFixed(8)),
    };
  } else if (next[scope]) {
    delete next[scope][itemId];
    if (Object.keys(next[scope]).length === 0) delete next[scope];
  }
  if (typeof window !== 'undefined') {
    try {
      if (Object.keys(next).length === 0) {
        window.localStorage.removeItem(WEAR_FIT_OVERRIDES_KEY);
        cachedFitRaw = null;
      } else {
        const serialized = JSON.stringify(next);
        window.localStorage.setItem(WEAR_FIT_OVERRIDES_KEY, serialized);
        cachedFitRaw = serialized;
      }
    } catch { /* ignore quota */ }
  }
  cachedFitOverrides = next;
  notifyWearFitListeners();
}

export function subscribeWearFitOverrides(listener: () => void): () => void {
  if (typeof window !== 'undefined' && !storageWatcherBound) {
    storageWatcherBound = true;
    window.addEventListener('storage', (e) => {
      if (e.key === WEAR_FIT_OVERRIDES_KEY) {
        cachedFitRaw = undefined;
        cachedFitOverrides = {};
        notifyWearFitListeners();
      }
    });
  }
  fitOverrideListeners.add(listener);
  return () => { fitOverrideListeners.delete(listener); };
}

const scenes = new Map<string, Promise<THREE.Group>>();
let fitPromise: Promise<Record<string, Record<string, WearFit>>> | null = null;
async function loadFits() {
  if (!fitPromise) fitPromise = (async () => {
    try { const res = await fetch('/pets/items/wear-fit.json'); if (res.ok) return (await res.json()).fits ?? {}; }
    catch { /* I3 may not have produced fits yet. */ }
    return {};
  })();
  return fitPromise;
}
export async function getEffectiveWearFit(kind: PetKind, itemId: string): Promise<WearFit> {
  return getWearFitOverride(kind, itemId) ?? getDefaultWearFit(kind, itemId);
}

export async function getDefaultWearFit(kind: PetKind, itemId: string): Promise<WearFit> {
  const fits = await loadFits();
  const supplied = fits[kind]?.[itemId];
  if (isValidWearFit(supplied)) return supplied;
  const slot = (getPetItem(itemId)?.behaviour as WearSlot) ?? 'head';
  return DEFAULT_WEAR_FITS[slot] ?? DEFAULT_WEAR_FITS.head;
}
export async function exportMergedWearFitJson(pet?: { kind: PetKind; id: string }): Promise<string> {
  const baseFits = await loadFits();
  const overrides = readWearFitOverrides();
  const merged: Record<string, Record<string, WearFit>> = {};
  for (const [kind, map] of Object.entries(baseFits)) {
    merged[kind] = { ...map };
  }
  for (const [kind, map] of Object.entries(overrides)) {
    if (kind.startsWith('pet:')) continue;
    merged[kind] = { ...(merged[kind] ?? {}), ...map };
  }
  if (pet) merged[pet.kind] = { ...merged[pet.kind], ...overrides[wearFitScope(pet.kind, pet.id)] };
  return JSON.stringify({ version: 1, fits: merged }, null, 2);
}
function loadWearScene(id: string): Promise<THREE.Group> {
  let pending = scenes.get(id);
  if (!pending) {
    pending = new GLTFLoader().loadAsync(getPetItem(id)!.glb).then((gltf) => gltf.scene).catch((error) => {
      scenes.delete(id);
      throw error;
    });
    scenes.set(id, pending);
  }
  return pending;
}
function cloneOwned(root: THREE.Group): THREE.Object3D {
  const copy = clone(root);
  const textures = new Map<THREE.Texture, THREE.Texture>();
  copy.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry = mesh.geometry.clone();
    const material = (mat: THREE.Material) => {
      const own = mat.clone();
      for (const [key, value] of Object.entries(own)) {
        if (value && (value as THREE.Texture).isTexture) {
          const source = value as THREE.Texture;
          if (!textures.has(source)) { const t = source.clone(); t.needsUpdate = true; textures.set(source, t); }
          (own as unknown as Record<string, unknown>)[key] = textures.get(source);
        }
      }
      return own;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(material) : material(mesh.material);
  });
  return copy;
}
export function disposeWearable(root: THREE.Object3D) {
  root.removeFromParent();
  const textures = new Set<THREE.Texture>();
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    mesh.geometry?.dispose();
    if ((node as THREE.SkinnedMesh).skeleton) (node as THREE.SkinnedMesh).skeleton.dispose();
    for (const mat of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) {
      const custom = mat.userData?.wearCustomMap as THREE.Texture | undefined;
      if (custom) textures.add(custom);
      for (const value of Object.values(mat)) if (value && (value as THREE.Texture).isTexture) textures.add(value as THREE.Texture);
      mat.dispose();
    }
  });
  textures.forEach((t) => t.dispose());
}
export function createWearableAttachments(kind: PetKind, getRoot: () => THREE.Object3D | null, changed: () => void, petId?: string) {
  const attached = new Map<string, THREE.Object3D>();
  let generation = 0;
  let disposed = false;
  let wanted: string[] = [];
  let latestStyles: Partial<Record<WearSlot, WearStyle>> = {};
  let cachedBaseFits: Record<string, Record<string, WearFit>> = {};

  function resolveMount(id: string, petRoot: THREE.Object3D) {
    const slot = (getPetItem(id)?.behaviour as WearSlot) ?? 'head';
    const slotDefault = DEFAULT_WEAR_FITS[slot] ?? DEFAULT_WEAR_FITS.head;
    const supplied = cachedBaseFits[kind]?.[id];
    // Ignore stale overrides pointing at a joint that does not exist on this rig.
    // A bad fit from a previous build should not make an equipped item disappear.
    for (const fit of [getWearFitOverride(kind, id, petId), supplied, slotDefault]) {
      if (!isValidWearFit(fit)) continue;
      const bone = petRoot.getObjectByName(fit.bone);
      if (bone) return { fit, bone };
    }
    return undefined;
  }

  function applyFitToAttached(id: string, root: THREE.Object3D) {
    const petRoot = getRoot();
    const mount = petRoot && resolveMount(id, petRoot);
    if (!mount) return;
    const {fit, bone} = mount;
    if (root.parent !== bone) bone.add(root);
    root.position.fromArray(fit.position);
    root.quaternion.fromArray(fit.quaternion).normalize();
    root.scale.setScalar(fit.scale);
  }

  const unsubFit = subscribeWearFitOverrides(() => {
    if (disposed || !attached.size) return;
    attached.forEach((root, id) => applyFitToAttached(id, root));
    changed();
  });

  async function set(ids: readonly string[], wearStyles?: Partial<Record<WearSlot, WearStyle>>) {
    latestStyles = wearStyles ?? {};
    wanted = Array.from(new Map(ids.map((id) => [getPetItem(id)?.behaviour, id])).values()).filter((id) => getPetItem(id)?.group === 'wear' && canWearPetItem(kind, id));
    const version = ++generation;
    for (const [id, root] of Array.from(attached)) if (!wanted.includes(id)) { disposeWearable(root); attached.delete(id); changed(); }
    if (disposed || !getRoot()) return;
    await Promise.all(wanted.map(async (id) => {
      try {
        const item = getPetItem(id)!;
        const slot = item.behaviour as WearSlot;
        const style = latestStyles[slot];
        const url = style?.artImages?.[id];
        const image = url ? await loadWearTexture(url) : undefined;
        if (disposed || generation !== version) return;
        let model = attached.get(id);
        if (!model) {
          const [fits, source] = await Promise.all([loadFits(), loadWearScene(id)]);
          if (disposed || generation !== version) return;
          cachedBaseFits = fits;
          const petRoot = getRoot();
          const mount = petRoot && resolveMount(id, petRoot);
          if (!mount) return;
          const {fit, bone} = mount;
          model = cloneOwned(source);
          model.position.fromArray(fit.position);
          model.quaternion.fromArray(fit.quaternion).normalize();
          model.scale.setScalar(fit.scale);
          bone.add(model);
          attached.set(id, model);
        }
        applyWearStyle(id, model, style, image, cachedBaseFits[kind]?.[id]?.unityFinish);
        changed();
      } catch { /* Missing GLBs never prevent the pet from rendering. */ }
    }));
  }
  let heldOpacity = 1;
  /** Fades the held-slot wearable out during HIDE_HELD_WEAR_CLIPS and back in after. True while still fading. */
  function update(clip: string, dt: number): boolean {
    const target = heldWearTargetOpacity(clip);
    const held = Array.from(attached).find(([id]) => getPetItem(id)?.behaviour === 'held')?.[1];
    if (!held) { heldOpacity = target; return false; }
    if (heldOpacity === target && (held.visible === target > 0)) return false;
    heldOpacity = stepWearFade(heldOpacity, target, dt);
    applyWearOpacity(held, heldOpacity);
    changed();
    return heldOpacity !== target;
  }
  /** Whether `update(clip, dt)` would still change something (keeps the renderer at its active rate). */
  const fading = (clip: string) => heldOpacity !== heldWearTargetOpacity(clip);
  return {
    set,
    update,
    fading,
    refresh: () => set(wanted, latestStyles),
    dispose() {
      disposed = true;
      generation++;
      unsubFit();
      attached.forEach(disposeWearable);
      attached.clear();
    },
  };
}
