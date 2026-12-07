import JSZip from 'jszip';
import type { LocalPack } from './library';
import { PACK_LIMIT, readPackFile } from './packs';

const collectionLimit = 96 * 1024 * 1024;
export interface ItemCollection {
  name: string;
  items: Array<{ name: string; pack: LocalPack }>;
}

export async function readItemCollection(file: Blob): Promise<ItemCollection> {
  if (!file.size || file.size > collectionLimit) throw new Error('Choose an item collection under 96 MB.');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const header = zip.file('pack.json');
  if (!header) throw new Error('The collection needs a pack.json manifest.');
  const manifest = JSON.parse(new TextDecoder().decode(await readPackFile(header, 32_768)));
  if (manifest?.schemaVersion !== 1 || typeof manifest.name !== 'string' || !manifest.name.trim() ||
      !Array.isArray(manifest.items) || !manifest.items.length || manifest.items.length > 128) {
    throw new Error('The item collection manifest is unsupported.');
  }
  const seen = new Set<string>();
  const items: ItemCollection['items'] = [];
  let remaining = collectionLimit;
  for (const entry of manifest.items) {
    const path: unknown = entry?.file;
    if (typeof path !== 'string' || !/^items\/[a-z0-9][a-z0-9_-]{0,95}\.petitem$/i.test(path) || seen.has(path.toLowerCase())) {
      throw new Error('The collection contains an invalid or duplicate item path.');
    }
    seen.add(path.toLowerCase());
    const source = zip.file(path);
    if (!source || source.unsafeOriginalName !== path) throw new Error('An item file is missing or has an invalid archive path.');
    const bytes = await readPackFile(source, Math.min(remaining, PACK_LIMIT));
    remaining -= bytes.byteLength;
    const name = typeof entry.name === 'string' ? entry.name.trim().slice(0, 80) : '';
    items.push({ name: name || path.slice(6, -8).replace(/[-_]/g, ' '),
      pack: { kind: 'item', filename: path.slice(6), file: new Blob([bytes]) } });
  }
  return { name: manifest.name.trim().slice(0, 80), items };
}
