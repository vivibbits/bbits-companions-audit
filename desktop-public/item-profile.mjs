import { readFile, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { build } from 'esbuild';

const CATALOG_FILE = 'lib/desktop/pet/petItems.ts';

function filterCatalogSource(source, name, selected) {
  const pattern = new RegExp('^(export const ' + name + ': readonly PetItem\\[\\] = )\\[(?:\\];|[\\s\\S]*?^\\];)', 'm');
  if (!pattern.test(source)) throw new Error('The shared inventory catalog has changed: ' + name);
  return source.replace(pattern, (_whole, prefix) => prefix + JSON.stringify(selected, null, 2) + ';');
}

async function catalogAt(root) {
  const sourceFile = resolve(root, CATALOG_FILE);
  const bundle = await build({
    entryPoints: [sourceFile], absWorkingDir: root, bundle: true, platform: 'node', format: 'esm', write: false,
    logLevel: 'silent',
  });
  const javascript = bundle.outputFiles[0]?.text;
  if (!javascript) throw new Error('Could not compile the inventory catalog.');
  const catalogUrl = `data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`;
  const catalog = await import(catalogUrl);
  return { source: await readFile(sourceFile, 'utf8'), petItems: catalog.PET_ITEMS, petFoods: catalog.PET_FOODS };
}

async function addAsset(root, assets, publicPath) {
  const normalized = publicPath.replaceAll('\\', '/').replace(/^\/+/, '');
  if (!normalized.startsWith('pets/') || normalized.split('/').includes('..')) {
    throw new Error(`Inventory asset path is outside public/pets: ${publicPath}`);
  }
  const path = resolve(root, 'public', normalized);
  const boundary = resolve(root, 'public') + sep;
  if (!path.startsWith(boundary)) throw new Error(`Inventory asset path escapes public/: ${publicPath}`);
  try {
    if ((await stat(path)).isFile()) assets.add(normalized);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    throw new Error(`Selected item asset is missing: public/${normalized}`);
  }
}

/**
 * Filter the runtime catalog and physical inventory files for a release profile.
 * Item identity is checked against the real TypeScript catalog, keeping item IDs
 * and names in one source of truth.
 */
export async function createItemProfile(root, itemIds, itemSizes = {}) {
  if (!Array.isArray(itemIds) || itemIds.some(id => typeof id !== 'string') || new Set(itemIds).size !== itemIds.length) {
    throw new Error('The public item selection must contain unique item IDs.');
  }
  const { source: catalogSource, petItems, petFoods } = await catalogAt(root);
  const catalogItems = [...petItems, ...petFoods];
  const byId = new Map(catalogItems.map(item => [item.id, item]));
  const unknown = itemIds.filter(id => !byId.has(id));
  if (unknown.length) throw new Error(`Unknown inventory item IDs: ${unknown.join(', ')}.`);
  const selectedItems = itemIds.map(id => byId.get(id));
  const selectedSet = new Set(itemIds);
  const withSize = item => item.group !== 'wear' && Object.hasOwn(itemSizes, item.id) ? { ...item, defaultSize: itemSizes[item.id] } : item;
  const items = petItems.filter(item => selectedSet.has(item.id)).map(withSize);
  const foods = petFoods.filter(item => selectedSet.has(item.id)).map(withSize);
  let source = filterCatalogSource(catalogSource, 'PET_ITEMS', items);
  source = filterCatalogSource(source, 'PET_FOODS', foods);
  const assets = new Set();
  const itemManifest = JSON.parse(await readFile(resolve(root, 'public/pets/items/items.json'), 'utf8'));
  const wearFit = JSON.parse(await readFile(resolve(root, 'public/pets/items/wear-fit.json'), 'utf8'));
  const filteredManifest = structuredClone(itemManifest);
  const filteredWearFit = structuredClone(wearFit);
  // The adult Vivi rig and private desktop fits do not belong in export profiles.
  if (filteredWearFit.fits) delete filteredWearFit.fits['creator-lifequest-vivi'];
  filteredManifest.items = Object.fromEntries(Object.entries(itemManifest.items).filter(([id]) => selectedSet.has(id)));
  for (const table of Object.values(filteredWearFit.fits ?? {})) {
    for (const id of Object.keys(table)) if (!selectedSet.has(id)) delete table[id];
  }
  const jsonAssets = new Map([
    ['pets/items/items.json', JSON.stringify(filteredManifest)],
    ['pets/items/wear-fit.json', JSON.stringify(filteredWearFit)],
  ]);

  for (const item of selectedItems) {
    const own = byId.get(item.id);
    for (const url of [own.glb, own.icon]) if (url) await addAsset(root, assets, url);
    const id = own.id.replace(/^workshop-/, '');
    const workshopManifest = `pets/workshop/manifests/${id}.item.json`;
    const workshopPath = resolve(root, 'public', workshopManifest);
    try {
      const manifest = JSON.parse(await readFile(workshopPath, 'utf8'));
      const glb = typeof manifest.glb === 'string' ? manifest.glb : `pets/workshop/models/${id}.glb`;
      const icon = typeof manifest.icon === 'string' ? manifest.icon : '';
      for (const path of [glb, icon]) if (path) await addAsset(root, assets, path);
      jsonAssets.set(workshopManifest, JSON.stringify(manifest));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return { source, assets, jsonAssets, items: selectedItems };
}
