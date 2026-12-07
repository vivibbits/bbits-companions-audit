import JSZip from 'jszip';
import type { ExpressionSchedule, FaceBeat } from './pet-runtime/expressions';
import { disposeWorkshopAsset, loadWorkshopGlbBuffer } from './workshop/workshopLoader';
import type { WorkshopLoadedAsset } from './workshop/types';

export const PACK_LIMIT = 12 * 1024 * 1024;
const METADATA_LIMIT = 64 * 1024;

export type PetAction = 'idle' | 'walk' | 'focus' | 'celebrate';
export type PackKind = 'pet' | 'item';
export interface PackExpressions {
  material: string;
  schedule: ExpressionSchedule;
  textures: ReadonlyMap<string, Blob>;
}

export interface CreatorAsset {
  kind: PackKind;
  name: string;
  petKind?: 'doro';
  itemCategory?: 'toy' | 'lure';
  expressions?: PackExpressions;
  asset: WorkshopLoadedAsset;
  actions: Partial<Record<PetAction, string>>;
}

interface ByteStream {
  on(event: 'data', callback: (chunk: Uint8Array) => void): void;
  on(event: 'error', callback: (error: Error) => void): void;
  on(event: 'end', callback: () => void): void;
  pause(): void;
  resume(): void;
}

export function readPackFile(file: JSZip.JSZipObject, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const entry = file as JSZip.JSZipObject & { internalStream(type: 'uint8array'): ByteStream };
    const stream = entry.internalStream('uint8array');
    const chunks: Uint8Array[] = [];
    let size = 0;
    stream.on('data', chunk => {
      size += chunk.byteLength;
      if (size > limit) {
        stream.pause();
        reject(new Error(`${file.name} exceeds its unpacked size limit.`));
        return;
      }
      chunks.push(chunk);
    });
    stream.on('error', reject);
    stream.on('end', () => {
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      resolve(bytes);
    });
    stream.resume();
  });
}

function checkGlb(buffer: ArrayBuffer): void {
  if (buffer.byteLength < 20 || buffer.byteLength > PACK_LIMIT) throw new Error('GLB exceeds the supported size or is incomplete.');
  const data = new DataView(buffer);
  const jsonLength = data.getUint32(12, true);
  if (data.getUint32(0, true) !== 0x46546c67 || data.getUint32(4, true) !== 2 ||
      data.getUint32(8, true) !== buffer.byteLength || data.getUint32(16, true) !== 0x4e4f534a ||
      jsonLength > buffer.byteLength - 20) throw new Error('Choose a valid GLB 2.0 model.');
  const metadata = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
  if (metadata.buffers?.some((entry: { uri?: string }) => 'uri' in entry) ||
      metadata.images?.some((entry: { uri?: string }) => 'uri' in entry)) {
    throw new Error('Export the GLB with textures and buffers embedded.');
  }
}

async function readExpressions(data: unknown, archive: JSZip): Promise<PackExpressions | undefined> {
  if (data === undefined) return;
  if (!data || typeof data !== 'object') throw new Error('Invalid pet expressions.');
  const { material, textures, clips, blink } = data as Record<string, unknown>;
  if (typeof material !== 'string' || !material.trim() || material.length > 96 ||
      !textures || typeof textures !== 'object' || Array.isArray(textures) ||
      !clips || typeof clips !== 'object' || Array.isArray(clips) || !blink || typeof blink !== 'object') {
    throw new Error('Invalid pet expressions.');
  }
  const entries = Object.entries(textures);
  if (!entries.length || entries.length > 10) throw new Error('Use up to ten expression textures.');
  const files = new Map<string, Blob>();
  let remaining = 8 * 1024 * 1024;
  for (const [face, name] of entries) {
    if (!/^[a-z0-9_]+$/.test(face) || typeof name !== 'string' || !/^[a-z0-9_]+\.webp$/.test(name)) {
      throw new Error('Expression files must be named WebP textures.');
    }
    if (face === 'face_open') continue;
    const texture = archive.file('expressions/' + name);
    if (!texture || texture.unsafeOriginalName !== 'expressions/' + name) throw new Error('Missing expression texture ' + name);
    const bytes = await readPackFile(texture, Math.min(remaining, 1024 * 1024));
    remaining -= bytes.byteLength;
    files.set(face, new Blob([bytes], { type: 'image/webp' }));
  }
  const clipEntries = Object.entries(clips);
  if (clipEntries.length > 128) throw new Error('Too many expression sequences.');
  const sequences: Record<string, FaceBeat[]> = Object.create(null);
  const validFace = (face: unknown): face is string => typeof face === 'string' && (face === 'face_open' || files.has(face));
  for (const [clip, beats] of clipEntries) {
    if (!Array.isArray(beats) || beats.length > 64 || !beats.every(beat =>
      beat && typeof beat.t === 'number' && Number.isFinite(beat.t) && beat.t >= 0 && validFace(beat.face))) {
      throw new Error('Invalid facial expression timing.');
    }
    sequences[clip] = beats.slice().sort((a, b) => a.t - b.t);
  }
  const { face, minGapSec, maxGapSec, durationSec } = blink as ExpressionSchedule['blink'];
  if (!validFace(face) || ![minGapSec, maxGapSec, durationSec].every(Number.isFinite) ||
      minGapSec < 0.1 || maxGapSec < minGapSec || maxGapSec > 60 || durationSec <= 0 || durationSec > 5) {
    throw new Error('Invalid blink timing.');
  }
  return { material, textures: files, schedule: { clips: sequences, blink: { face, minGapSec, maxGapSec, durationSec } } };
}

export async function loadCreatorAsset(file: Blob, filename: string, kind: PackKind): Promise<CreatorAsset> {
  if (file.size > PACK_LIMIT) throw new Error('Choose a pack under 12 MB.');
  let model = await file.arrayBuffer();
  let metadata: Record<string, unknown> = {};
  let expressions: PackExpressions | undefined;
  if (!/\.glb$/i.test(filename)) {
    const extension = kind === 'pet' ? /\.petpack$/i : /\.petitem$/i;
    if (!extension.test(filename)) throw new Error(`Choose a GLB or ${kind === 'pet' ? '.petpack' : '.petitem'} file.`);
    const archive = await JSZip.loadAsync(model);
    const scene = archive.file('model.glb');
    if (!scene) throw new Error('The pack needs model.glb at the top level.');
    const manifest = archive.file(kind === 'pet' ? 'pet.json' : 'item.json');
    if (manifest) {
      const bytes = await readPackFile(manifest, METADATA_LIMIT);
      const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('The pack manifest must be a JSON object.');
      metadata = parsed as Record<string, unknown>;
      if (metadata.schemaVersion !== '1.0') throw new Error('Use creator pack schema version 1.0.');
    }
    if (kind === 'pet') expressions = await readExpressions(metadata.expressions, archive);
    model = (await readPackFile(scene, PACK_LIMIT)).buffer;
  }
  checkGlb(model);
  const asset = await loadWorkshopGlbBuffer(model, {
    idHint: filename.replace(/\.[^.]+$/, ''),
    siblingManifest: kind === 'item' && Object.keys(metadata).length ? metadata as unknown as WorkshopLoadedAsset['manifest'] : undefined,
    skipMaterialAdapt: kind === 'pet',
    triangleCap: kind === 'pet' ? 30_000 : undefined,
  });
  if (!asset.validation.valid || asset.bounds.isEmpty() || asset.validation.maxTextureSize > 2048) {
    disposeWorkshopAsset(asset);
    throw new Error(asset.validation.errors[0] || 'Use a model with visible geometry and textures up to 2048px.');
  }
  const actions: CreatorAsset['actions'] = {};
  if (kind === 'pet') {
    const clips = metadata.clips as Partial<Record<PetAction, unknown>> | undefined;
    for (const action of ['idle', 'walk', 'focus', 'celebrate'] as const) {
      const clip = clips?.[action];
      if (typeof clip === 'string' && !asset.clips.has(clip)) {
        disposeWorkshopAsset(asset);
        throw new Error(`Animation “${clip}” for ${action} is missing from the GLB.`);
      }
      actions[action] = typeof clip === 'string' ? clip : Array.from(asset.clips.keys()).find(name => name.toLowerCase() === action);
    }
  }
  const name = typeof metadata.name === 'string' && metadata.name.trim() ? metadata.name.trim() : filename.replace(/\.[^.]+$/, '');
  const itemCategory = kind === 'item' && (metadata.category === 'toy' || metadata.category === 'lure') ? metadata.category : undefined;
  return { kind, name: name.slice(0, 80), asset, actions, expressions, itemCategory,
    ...(kind === 'pet' && metadata.id === 'lifequest.fan.doro' ? { petKind: 'doro' as const } : {}) };

}
