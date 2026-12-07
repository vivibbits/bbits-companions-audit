import JSZip from 'jszip';
import type { LocalPack } from './library';
import { PACK_LIMIT, readPackFile } from './packs';

interface PackEntry {
  kind: LocalPack['kind'];
  filename: string;
}

export async function createLoadout(packs: readonly LocalPack[]): Promise<Blob> {
  const zip = new JSZip();
  const entries: PackEntry[] = [];
  for (const pack of packs) {
    entries.push({ kind: pack.kind, filename: pack.filename });
    zip.file(`${pack.kind}.bin`, await pack.file.arrayBuffer());
  }
  zip.file('loadout.json', JSON.stringify({ version: 1, entries }));
  return zip.generateAsync({ type: 'blob', compression: 'STORE' });
}

export async function readLoadout(file: Blob): Promise<LocalPack[]> {
  if (file.size > PACK_LIMIT * 2 + 4096) throw new Error('This Companion loadout is too large.');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const manifest = zip.file('loadout.json');
  if (!manifest) throw new Error('Choose a LifeQuest Companion loadout.');
  const value: { version?: unknown; entries?: unknown } | null = JSON.parse(new TextDecoder().decode(await readPackFile(manifest, 4096)));
  if (value?.version !== 1 || !Array.isArray(value.entries) || value.entries.length > 2) {
    throw new Error('This Companion loadout version is unsupported.');
  }
  const packs: LocalPack[] = [];
  for (const entry of value.entries) {
    const kind: unknown = entry?.kind;
    const filename: unknown = entry?.filename;
    if ((kind !== 'pet' && kind !== 'item') || typeof filename !== 'string' || !filename || filename.length > 255 ||
        packs.some(pack => pack.kind === kind)) throw new Error('The loadout contains an invalid pack entry.');
    const bytes = zip.file(`${kind}.bin`);
    if (!bytes) throw new Error(`The loadout is missing its ${kind} file.`);
    packs.push({ kind, filename, file: new Blob([await readPackFile(bytes, PACK_LIMIT)]) });
  }
  return packs;
}
