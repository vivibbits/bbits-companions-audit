import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { publicCharacterSelection } from './character-profile.mjs';

const assetDirectoryByTheme = {
  'atelier-dark': 'atelier-dark',
  'atelier-light': 'atelier-light',
  'cloudmint-breeze': 'cloudmint',
  'cozy-paper': 'cozy',
  'field-protocol': 'field',
  'mochi-pop': 'mochi',
  'pop-tactical': 'pop-tactical',
  'seed-packet': 'seed-packet',
  'starlight-voyage': 'starlight',
  'sunlit-cloudmint': 'cloudmint',
};

export async function readReleaseProfile(root, main, flags) {
  const index = flags.indexOf('--profile');
  const requested = index < 0 ? null : flags[index + 1];
  if (index >= 0 && (!requested || requested.startsWith('--') || flags.lastIndexOf('--profile') !== index)) {
    throw new Error('Pass one JSON release profile after --profile.');
  }
  if (!requested && main) {
    if (flags.includes('--installer') || flags.includes('--export')) {
      throw new Error('Choose themes and items in Full Edition’s Companion Release page, then pass its JSON file using --profile.');
    }
    return null;
  }
  if (requested && !main) throw new Error('This source snapshot already has a public release profile.');
  const path = requested ? resolve(requested) : join(root, 'public-release-profile.json');
  const profile = JSON.parse(await readFile(path, 'utf8'));
  const validIds = ids => Array.isArray(ids) && ids.every(id => typeof id === 'string' && /^[a-z0-9_-]+$/.test(id))
    && new Set(ids).size === ids.length;
  if (profile?.version !== 1 || !validIds(profile.themeIds) || !profile.themeIds.includes(profile.defaultThemeId) || !validIds(profile.itemIds)) {
    throw new Error('Choose a default among the selected themes and export a valid Companion release profile.');
  }
  const characters = publicCharacterSelection(profile.characterIds, profile.defaultCharacterId);
  if (!characters) throw new Error('Choose a valid public character roster and starter. Doro and private packs are not exportable.');
  const itemSizes = profile.itemSizes;
  if (itemSizes !== undefined && (!itemSizes || typeof itemSizes !== 'object' || Array.isArray(itemSizes) ||
    Object.entries(itemSizes).some(([id, size]) => !/^[a-z0-9_-]+$/.test(id) || !Number.isFinite(size) || size < 0.5 || size > 2))) {
    throw new Error('Choose item sizes between 50% and 200%.');
  }
  return { version: 1, themeIds: profile.themeIds, defaultThemeId: profile.defaultThemeId, itemIds: profile.itemIds, ...characters, ...(itemSizes ? { itemSizes } : {}) };
}

export async function prepareThemeSource(root, filename, profile) {
  const source = await readFile(join(root, filename), 'utf8');
  const registry = /^export const DECK_SKINS: DeckSkin\[\] = \[\r?\n([\s\S]*?)^\];/m;
  const captured = registry.exec(source);
  if (!captured) throw new Error('Could not read the shared theme registry.');
  const blocks = captured[1].match(/^  \{\r?\n[\s\S]*?^  \},/gm);
  const byId = new Map(blocks?.map(block => [/^    id: "([a-z0-9-]+)",/m.exec(block)?.[1], block]));
  const selected = profile.themeIds.map(id => {
    const block = byId.get(id);
    if (!block || !assetDirectoryByTheme[id]) throw new Error(`Unknown public theme: ${id}`);
    return block;
  });
  const defaultLine = /^export const DEFAULT_DECK_SKIN: DeckSkinId = "[a-z0-9-]+";/m;
  if (!defaultLine.test(source)) throw new Error('The default theme definition has changed.');
  return source.replace(registry, () => `export const DECK_SKINS: DeckSkin[] = [\n${selected.join('\n')}\n];`)
    .replace(defaultLine, () => `export const DEFAULT_DECK_SKIN: DeckSkinId = ${JSON.stringify(profile.defaultThemeId)};`);
}

export function skinAssetAllowed(asset, themeIds) {
  const prefix = /^assets\/skins\/([^/]+)\//.exec(asset);
  return !prefix || themeIds.some(id => assetDirectoryByTheme[id] === prefix[1]);
}
