import React from 'react';
import JSZip from 'jszip';
import { loadCreatorAsset, PACK_LIMIT, readPackFile } from '../companion/src/packs';
import { readItemCollection, type ItemCollection } from '../companion/src/item-collection';
import type { CompanionUpdateState } from '../companion/src/updates';
import { disposeWorkshopAsset } from '../companion/src/workshop/workshopLoader';
import { getAvailablePetKinds, isAvailablePetKind, registerCreatorPet, setAvailablePetKinds, PET_KINDS, type PetKind } from '../lib/desktop/pet/petKinds';
import { getPetItem, PET_ITEM_CATALOG, registerPetItem, type PetItem } from '../lib/desktop/pet/petItems';
import { configureLocalPetInventory, unlockPetItem } from '../lib/desktop/pet/sharedInventory';
import { DESK_PET_SETTINGS_KEY, readDeskPetSettings, writeDeskPetSettings, type PlacedProp } from '../lib/desktop/pet/settings';
import { registerImportedPetVoices, type PetVoiceId } from '../lib/desktop/pet/petSound';
import { registerPublicCast } from './public-cast';
import characterSelection from './public-character-selection.json';
import { PublicLoadoutExport } from './loadout-export';
import { migrateLegacyCompanion } from './legacy-upgrade';

type PackKind = 'pet' | 'item';
interface AssetRecord { id: string; name: string; file: Blob; kind: PackKind | 'doro' }
async function readImportedPacks() {
  const records = await assetTransaction('readonly', store => store.getAll()) as AssetRecord[];
  return records.map(record => ({
    id: record.id,
    kind: record.kind === 'item' ? 'item' as const : 'pet' as const,
    filename: record.name,
    file: record.file,
  }));
}

function assetTransaction<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('lifequest-companion-source-assets', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('assets', { keyPath: 'id' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('assets', mode);
      const request = operation(tx.objectStore('assets'));
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

const activeURLs = new Map<string, { files: string[]; unregister?: () => void }>();

async function readPetVoices(archive: JSZip | undefined): Promise<Partial<Record<PetVoiceId, Blob>>> {
  const manifestFile = archive?.file('pet.json');
  if (!manifestFile) return {};
  const manifest = JSON.parse(new TextDecoder().decode(await readPackFile(manifestFile, 64 * 1024))) as { voices?: unknown };
  if (!manifest.voices || typeof manifest.voices !== 'object' || Array.isArray(manifest.voices)) return {};
  const recordings: Partial<Record<PetVoiceId, Blob>> = {};
  let total = 0;
  for (const [id, filename] of Object.entries(manifest.voices)) {
    if (!['voice', 'voice_question', 'voice_hop'].includes(id) || typeof filename !== 'string' || !/^[a-z0-9_-]+\.(ogg|mp3)$/i.test(filename)) {
      throw new Error('The pet pack has an invalid voice entry.');
    }
    const entry = archive!.file('voices/' + filename);
    if (!entry || entry.unsafeOriginalName !== 'voices/' + filename) throw new Error('A pet voice recording is missing from the pack.');
    const bytes = await readPackFile(entry, 4 * 1024 * 1024);
    total += bytes.byteLength;
    if (total > 8 * 1024 * 1024) throw new Error('Pet voice recordings exceed the pack limit.');
    recordings[id as PetVoiceId] = new Blob([bytes], { type: filename.toLowerCase().endsWith('.ogg') ? 'audio/ogg' : 'audio/mpeg' });
  }
  return recordings;
}

async function prepareAsset(record: AssetRecord) {
  const source = await loadCreatorAsset(record.file, record.name, record.kind === 'item' ? 'item' : 'pet');
  try {
    const archive = /\.glb$/i.test(record.name) ? undefined : await JSZip.loadAsync(record.file);
    const voices = source.kind === 'pet' ? await readPetVoices(archive) : {};
    const model = archive?.file('model.glb');
    const glb = model ? new Blob([await readPackFile(model, PACK_LIMIT)], { type: 'model/gltf-binary' }) : record.file;
    return {
      glb, voices, name: source.name, actions: source.actions, expressions: source.expressions,
      fanPet: source.petKind === 'doro', bounds: source.asset.size.toArray() as [number, number, number],
      itemManifest: source.kind === 'item' ? source.asset.manifest : undefined, itemCategory: source.itemCategory,
    };
  } finally {
    disposeWorkshopAsset(source.asset);
  }
}

function activate(record: AssetRecord, source: Awaited<ReturnType<typeof prepareAsset>>): PetKind | null {
  const url = URL.createObjectURL(source.glb);
  const files = [url];
  const previous = activeURLs.get(record.id);
  previous?.unregister?.();
  previous?.files.forEach(oldURL => URL.revokeObjectURL(oldURL));

  if (record.kind === 'item') {
    const manifest = source.itemManifest;
    const known = getPetItem(manifest?.id);
    const category = source.itemCategory;
    const defaultStyle = category === 'toy' ? { group: 'toy', behaviour: 'yarn' } as const
      : category === 'lure' ? { group: 'toy', behaviour: 'feather' } as const
      : { group: 'place', behaviour: 'sniff' } as const;
    const entry: PetItem = {
      ...(known ?? defaultStyle), id: record.id, displayName: source.name, glb: url, icon: '',
      bounds: source.bounds, workshopManifest: manifest,
    };
    activeURLs.set(record.id, { files, unregister: registerPetItem(entry) });
    unlockPetItem(record.id);
    return null;
  }

  const textures: Record<string, string> = {};
  source.expressions?.textures.forEach((texture, face) => {
    const faceURL = URL.createObjectURL(texture);
    textures[face] = faceURL;
    files.push(faceURL);
  });
  const expressions = source.expressions ? { ...source.expressions.schedule, textures } : {
    clips: {}, blink: { face: 'face_open', minGapSec: 4, maxGapSec: 8, durationSec: 0.2 }, textures,
  };
  const kind: PetKind = source.fanPet ? 'doro' : `creator-${record.id}`;
  let unregisterVisual: (() => void) | undefined;
  if (kind === 'doro') {
    Object.assign(PET_KINDS.doro, {
      glbUrl: url,
      expressionsBaseUrl: '',
      faceMaterialName: source.expressions?.material ?? PET_KINDS.doro.faceMaterialName,
      expressions,
    });
    if (!isAvailablePetKind(kind)) setAvailablePetKinds([...getAvailablePetKinds(), kind]);
  } else {
    unregisterVisual = registerCreatorPet(kind, {
      label: source.name, glbUrl: url, expressions, actions: source.actions,
      faceMaterialName: source.expressions?.material ?? '',
    });
  }
  const unregisterVoices = registerImportedPetVoices(kind, source.voices);
  activeURLs.set(record.id, { files, unregister: () => { unregisterVisual?.(); unregisterVoices(); } });
  return kind;
}

function oldObject(key: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch { /* The default placement can still be restored. */ }
  return {};
}

function restoreLegacyItem(id: string, oldId: string) {
  const settings = readDeskPetSettings();
  if (settings.props?.some(prop => prop.id === id)) return;
  const position = oldObject('lifequest-companion-prop-position:' + oldId);
  const sizes = oldObject('lifequest-companion-item-sizes-v1');
  const appearance = oldObject('lifequest-companion-item-appearance:' + oldId);
  const placement: PlacedProp = {
    id,
    x: typeof position.x === 'number' ? position.x : innerWidth * 0.65,
    y: typeof position.y === 'number' ? position.y : innerHeight - 40,
  };
  if (typeof sizes[oldId] === 'number') placement.size = sizes[oldId];
  if (appearance.facing === 'left' || appearance.facing === 'right' || appearance.facing === 'front') placement.facing = appearance.facing;
  if (typeof appearance.closed === 'boolean') placement.boxClosed = appearance.closed;
  if (typeof appearance.label === 'string') placement.boxLabelText = appearance.label;
  if (typeof appearance.cap === 'string') placement.capColor = appearance.cap;
  if (typeof appearance.switchColor === 'string') placement.switchColor = appearance.switchColor;
  writeDeskPetSettings({ ...settings, props: [...(settings.props ?? []), placement] });
}

async function installAsset(id: string, file: Blob, filename: string, kind: PackKind, legacy = false): Promise<PetKind | null> {
  const record: AssetRecord = { id: kind === 'item' ? `workshop-import-${id}` : id, name: filename, file, kind };
  const source = await prepareAsset(record);
  if (source.fanPet) record.id = 'fan-doro';
  await assetTransaction('readwrite', store => store.put(record));
  const pet = activate(record, source);
  if (legacy && source.itemManifest) restoreLegacyItem(record.id, source.itemManifest.id);
  return pet;
}

async function installCollection(name: string, entries: readonly ItemCollection['items'][number][]) {
  const models: Array<{ record: AssetRecord; source: Awaited<ReturnType<typeof prepareAsset>> }> = [];
  for (const { pack } of entries) {
    const key = new TextEncoder().encode(name + '\0' + pack.filename);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', key));
    const token = Array.from(digest.slice(0, 12), byte => byte.toString(16).padStart(2, '0')).join('');
    const record: AssetRecord = { id: 'workshop-import-collection-' + token, name: pack.filename, file: pack.file, kind: 'item' };
    models.push({ record, source: await prepareAsset(record) });
  }
  await assetTransaction('readwrite', store => {
    for (const { record } of models) store.put(record);
    return store.count();
  });
  for (const { record, source } of models) activate(record, source);
}

export async function preparePublicAssets(): Promise<void> {
  configureLocalPetInventory();
  for (const item of PET_ITEM_CATALOG) unlockPetItem(item.id);
  setAvailablePetKinds(['little-vivi']);
  registerPublicCast(characterSelection.characterIds);
  registerImportedPetVoices('doro', {});
  for (const entry of await assetTransaction('readonly', store => store.getAll()) as AssetRecord[]) {
    try { activate(entry, await prepareAsset(entry)); }
    catch (error) { console.warn('Could not restore a creator pack', error); }
  }
  const hasLocalSettings = Boolean(localStorage.getItem(DESK_PET_SETTINGS_KEY));
  await migrateLegacyCompanion({
    install: (id, file, name, kind) => installAsset(id, file, name, kind, true),
    installCollection,
    async restoreRoster(roster, preferences) {
      if (!roster.length && !Object.keys(preferences).length) return;
      const settings = readDeskPetSettings();
      const restored = [...settings.pets];
      for (const { id, kind, primary, size } of roster) {
        if (!isAvailablePetKind(kind)) continue;
        if (primary) {
          if (!restored.length || (restored.length === 1 && restored[0].id === 'pet-1' && restored[0].kind === 'little-vivi')) {
            restored[0] = { ...restored[0], id, kind, ...(size !== undefined ? { size } : {}) };
          }
        } else if (!restored.some(pet => pet.id === id)) {
          restored.push({ id, kind, ...(size !== undefined ? { size } : {}) });
        }
      }
      writeDeskPetSettings({ ...settings, ...(!hasLocalSettings ? preferences : {}), pets: restored });
    },
  });
  // Apply the starter only on a fresh install, after giving legacy saves priority.
  const starter = characterSelection.defaultCharacterId === 'little-vivi'
    ? 'little-vivi' : 'creator-lifequest-' + characterSelection.defaultCharacterId;
  if (!localStorage.getItem(DESK_PET_SETTINGS_KEY) && isAvailablePetKind(starter)) {
    writeDeskPetSettings({ ...readDeskPetSettings(), pets: [{ id: 'pet-1', kind: starter }] });
  }
}

export function PublicLibrary({ close, updates }: { close: () => void; updates: CompanionUpdateState }) {
  const [message, setMessage] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [revision, refreshPacks] = React.useReducer(value => value + 1, 0);
  const installBatch = async (file: File) => {
    setBusy(true);
    setMessage('');
    try {
      const collection = await readItemCollection(file);
      await installCollection(collection.name, collection.items);
      refreshPacks();
      setMessage(`Installed ${collection.items.length} item${collection.items.length === 1 ? '' : 's'} from ${collection.name}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not load this item collection.');
    } finally {
      setBusy(false);
    }
  };
  const install = async (file: File, kind: PackKind) => {
    setBusy(true);
    const id = crypto.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2);
    try {
      await installAsset(id, file, file.name, kind);
      refreshPacks();
      setMessage(kind === 'pet' ? 'Pet added. Open the pet menu to select it.' : 'Item added to Inventory.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not load this pack.');
    } finally {
      setBusy(false);
    }
  };
  return <section className="public-tools creator-tools tauri-interactive" data-ui="modal" role="dialog" aria-label="Creator packs and updates">
    <header><strong>Creator packs and updates</strong><button type="button" onClick={close}>Close</button></header>
    <label>Import item <input type="file" accept=".glb,.petitem" disabled={busy} onChange={event => { const file = event.target.files?.[0]; if (file) void install(file, 'item'); }} /></label>
    <label>Import custom pet <input type="file" accept=".glb,.petpack" disabled={busy} onChange={event => { const file = event.target.files?.[0]; if (file) void install(file, 'pet'); }} /></label>
    <label>Import item collection <input type="file" accept=".lqpack" disabled={busy} onChange={event => {
      const file = event.target.files?.[0];
      if (file) void installBatch(file);
      event.currentTarget.value = '';
    }} /></label>
    {message && <p role="status">{message}</p>}
    <button type="button" aria-expanded={exportOpen} onClick={() => setExportOpen(open => !open)}>Export for Full Edition</button>
    {exportOpen && <PublicLoadoutExport revision={revision} readPacks={readImportedPacks} />}
    {updates.enabled ? <section id="app-updates" aria-label="App updates">
      <strong>App updates{updates.installed ? ' · v' + updates.installed : ''}</strong>
      <p id="update-status" role="status">{updates.notice || 'Check for a newer Windows release.'}</p>
      {updates.latest && updates.canInstall
        ? <button id="install-update" type="button" disabled={updates.busy} onClick={() => void updates.install()}>Install update</button>
        : null}
      <button id="view-downloads" type="button" onClick={() => void updates.openDownloads()}>
        {updates.latest ? 'Get v' + updates.latest + ' on GitHub' : 'Open downloads on GitHub'}
      </button>
      <button id="check-updates" type="button" disabled={updates.busy} onClick={() => void updates.check(true)}>Check for updates</button>
    </section> : null}
  </section>;
}
