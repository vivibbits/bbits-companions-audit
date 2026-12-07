import JSZip from 'jszip';
import { createLoadout } from '../companion/src/loadout';
import type { LocalPack } from '../companion/src/library';
import { PACK_LIMIT, readPackFile } from '../companion/src/packs';

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const WEBP_EXTENSION = 'EXT_texture_webp';
const TEXTURE_LIMIT = 2048;
const ANIMATION_LIMIT = 32;

interface GltfDocument {
  buffers?: { byteLength: number; uri?: string }[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number }[];
  images?: { bufferView?: number; mimeType?: string; uri?: string }[];
  textures?: { source?: number; extensions?: Record<string, unknown> }[];
  animations?: { name?: string }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
}

function readGlb(bytes: Uint8Array<ArrayBuffer>) {
  if (bytes.byteLength < 20 || bytes.byteLength > PACK_LIMIT) throw new Error('Choose a complete GLB under 12 MB.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(0, true) !== GLB_MAGIC || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== bytes.byteLength ||
      view.getUint32(16, true) !== JSON_CHUNK || !jsonLength || jsonLength > bytes.length - 20 || jsonLength % 4 !== 0) {
    throw new Error('The creator file does not contain a complete GLB 2.0 model.');
  }
  const binaryHead = 20 + jsonLength;
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, binaryHead))) as GltfDocument;
  if (json.buffers?.some(buffer => buffer.uri !== undefined) || json.images?.some(image => image.uri !== undefined)) {
    throw new Error('Embed all textures and buffers in the GLB.');
  }
  if (bytes.length === binaryHead) return { json, binary: new Uint8Array(0) };
  if (bytes.length < binaryHead + 8 || view.getUint32(binaryHead + 4, true) !== BIN_CHUNK ||
      view.getUint32(binaryHead, true) !== bytes.length - binaryHead - 8) {
    throw new Error('The GLB binary data is incomplete.');
  }
  return { json, binary: bytes.subarray(binaryHead + 8) };
}

function writeGlb(json: GltfDocument, binary: readonly Uint8Array<ArrayBuffer>[]): Blob {
  const metadata = new TextEncoder().encode(JSON.stringify(json));
  const pad = (length: number) => (4 - length % 4) % 4;
  const metadataPad = new Uint8Array(pad(metadata.length)).fill(32);
  if (metadata.length + metadataPad.length > 1024 * 1024) throw new Error('The GLB metadata exceeds Garden’s 1 MB limit.');
  const binaryLength = binary.reduce((size, part) => size + part.length, 0);
  const binaryPad = new Uint8Array(pad(binaryLength));
  const binHeader = new Uint8Array(binaryLength ? 8 : 0);
  const header = new Uint8Array(20);
  const total = header.length + metadata.length + metadataPad.length + binHeader.length + binaryLength + binaryPad.length;
  if (total > PACK_LIMIT) throw new Error('The converted model exceeds Garden’s 12 MB limit.');
  const view = new DataView(header.buffer);
  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, metadata.length + metadataPad.length, true);
  view.setUint32(16, JSON_CHUNK, true);
  if (binHeader.length) {
    const bin = new DataView(binHeader.buffer);
    bin.setUint32(0, binaryLength + binaryPad.length, true);
    bin.setUint32(4, BIN_CHUNK, true);
  }
  return new Blob([header, metadata, metadataPad, binHeader, ...binary, binaryPad], { type: 'model/gltf-binary' });
}

async function normalizeTexture(bytes: Uint8Array<ArrayBuffer>, mime: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }));
  try {
    const factor = Math.min(1, TEXTURE_LIMIT / Math.max(bitmap.width, bitmap.height));
    if (factor === 1 && (mime === 'image/png' || mime === 'image/jpeg')) return null;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(bitmap.width * factor));
    canvas.height = Math.max(1, Math.floor(bitmap.height * factor));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This app window could not convert the embedded texture.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(result => result ? resolve(result) : reject(new Error('Could not save the embedded texture as PNG.')), 'image/png');
    });
    return new Uint8Array(await png.arrayBuffer());
  } finally { bitmap.close(); }
}

async function gardenModel(bytes: Uint8Array<ArrayBuffer>, keepClips: Set<string>): Promise<Blob> {
  const { json, binary } = readGlb(bytes);
  const parts = [binary];
  const views = json.bufferViews ?? [];
  let binaryLength = binary.length;
  let changed = false;

  for (const image of json.images ?? []) {
    const imageView = image.bufferView === undefined ? undefined : views[image.bufferView];
    const start = imageView?.byteOffset ?? 0;
    if (!imageView || imageView.buffer !== 0 || !Number.isSafeInteger(start) || start < 0 ||
        !Number.isSafeInteger(imageView.byteLength) || imageView.byteLength <= 0 || start + imageView.byteLength > binary.length) {
      throw new Error('An embedded texture has invalid GLB data.');
    }
    const mime = image.mimeType ?? '';
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) throw new Error('Garden export supports PNG, JPEG and WebP texture sources.');
    const converted = await normalizeTexture(binary.subarray(start, start + imageView.byteLength), mime);
    if (!converted) continue;
    const padding = new Uint8Array((4 - binaryLength % 4) % 4);
    binaryLength += padding.length;
    image.bufferView = views.length;
    image.mimeType = 'image/png';
    views.push({ buffer: 0, byteOffset: binaryLength, byteLength: converted.length });
    parts.push(padding, converted);
    binaryLength += converted.length;
    changed = true;
  }

  for (const texture of json.textures ?? []) {
    const webp = texture.extensions?.[WEBP_EXTENSION] as { source?: number } | undefined;
    if (!webp) continue;
    const source = webp.source;
    if (source === undefined || !json.images?.[source] || json.images[source].mimeType !== 'image/png') {
      throw new Error('A WebP texture refers to missing image data.');
    }
    texture.source = source;
    delete texture.extensions![WEBP_EXTENSION];
    if (!Object.keys(texture.extensions!).length) delete texture.extensions;
    changed = true;
  }
  if (json.extensionsUsed?.includes(WEBP_EXTENSION) || json.extensionsRequired?.includes(WEBP_EXTENSION)) {
    json.extensionsUsed = json.extensionsUsed?.filter(extension => extension !== WEBP_EXTENSION);
    json.extensionsRequired = json.extensionsRequired?.filter(extension => extension !== WEBP_EXTENSION);
    changed = true;
  }
  if (json.animations && json.animations.length > ANIMATION_LIMIT) {
    const required = json.animations.filter(clip => clip.name !== undefined && keepClips.has(clip.name));
    if (required.length > ANIMATION_LIMIT) throw new Error('This pack maps more than 32 clips. Keep at most 32 mapped animations for Garden.');
    const optional = json.animations.filter(clip => !required.includes(clip));
    const selected = new Set([...required, ...optional.slice(0, ANIMATION_LIMIT - required.length)]);
    json.animations = json.animations.filter(clip => selected.has(clip));
    changed = true;
  }
  if (!changed) return new Blob([bytes], { type: 'model/gltf-binary' });
  if (json.buffers?.[0]) json.buffers[0].byteLength = binaryLength;
  json.bufferViews = views;
  return writeGlb(json, parts);
}

async function gardenPack(pack: LocalPack): Promise<LocalPack> {
  if (/\.glb$/i.test(pack.filename)) {
    return { ...pack, file: await gardenModel(new Uint8Array(await pack.file.arrayBuffer()), new Set(['idle'])) };
  }
  const archive = await JSZip.loadAsync(await pack.file.arrayBuffer());
  const model = archive.file('model.glb');
  if (!model) throw new Error('The creator pack needs model.glb at the top level.');
  const manifestName = pack.kind === 'pet' ? 'pet.json' : 'item.json';
  const manifestEntry = archive.file(manifestName);
  const manifest = manifestEntry
    ? JSON.parse(new TextDecoder().decode(await readPackFile(manifestEntry, 64 * 1024))) as Record<string, unknown> : undefined;
  const preferred = pack.kind === 'pet' ? manifest?.clips : manifest?.animations;
  const names = new Set(['idle', ...Object.values(preferred ?? {}).filter((value): value is string => typeof value === 'string')]);
  const suitable = new JSZip();
  const glb = await gardenModel(await readPackFile(model, PACK_LIMIT), names);
  suitable.file('model.glb', await glb.arrayBuffer());
  if (manifest) {
    delete manifest.voices;
    delete manifest.expressions;
    suitable.file(manifestName, JSON.stringify(manifest));
  }
  const file = await suitable.generateAsync({ type: 'blob' });
  if (file.size > PACK_LIMIT) throw new Error('The converted creator pack exceeds Garden’s 12 MB limit.');
  return { ...pack, file };
}

export async function createGardenLoadout(packs: readonly LocalPack[]): Promise<Blob> {
  const prepared: LocalPack[] = [];
  for (const pack of packs) prepared.push(await gardenPack(pack));
  return createLoadout(prepared);
}
