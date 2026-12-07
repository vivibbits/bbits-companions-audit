import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { isTauri } from '../desktopWindows';
import { baseItemId, getPetItem } from './petItems';
import { normalizePropRotation, sanitizeTreeDecorConfig, type PlacedProp } from './settings';

const META = ['size', 'capColor', 'switchColor', 'soundProfile', 'facing', 'rotation', 'boxClosed', 'boxLabelText', 'boxLabelColor', 'boxTexture', 'treeDecor'] as const;
export type PetItemCustomization = Pick<PlacedProp, typeof META[number]>;
type Field = typeof META[number] | 'owned' | 'favorite';
type Fields = Partial<Record<Field, string>>;
export type PetInventory = Record<string, Fields>;
interface NativeField { instanceId: string; field: Field; value: string }

let localOnly = false;
export function configureLocalPetInventory(): void { localOnly = true; }
const useNativeInventory = () => !localOnly && isTauri();

const STORAGE = 'lifequest.pet-inventory.v1';
const initial = (): PetInventory => ({
  'desk-yarn': { owned: 'true' }, 'desk-feather': { owned: 'true' }, 'desk-fish-treat': { owned: 'true' },
});
const listeners = new Set<(state: PetInventory) => void>();
let state: PetInventory | undefined;
const pending = new Map<string, Promise<unknown>>();
let poll: ReturnType<typeof setInterval> | undefined;
let reading: Promise<void> | undefined;
let revision = 0;

function snapshot(): PetInventory {
  if (state) return state;
  if (typeof window === 'undefined') return initial();
  let saved: PetInventory = {};
  try { saved = JSON.parse(localStorage.getItem(STORAGE) ?? '{}') as PetInventory; }
  catch { /* Use the starter items if the local cache is corrupt. */ }
  return state = { ...initial(), ...saved };
}

function publish(next: PetInventory) {
  if (JSON.stringify(snapshot()) === JSON.stringify(next)) return;
  state = next;
  try { localStorage.setItem(STORAGE, JSON.stringify(next)); }
  catch { /* The native inventory is independent of browser storage availability. */ }
  listeners.forEach((listener) => listener(next));
}

function refresh(): Promise<void> {
  if (reading) return reading;
  if (!useNativeInventory() || pending.size) return Promise.resolve();
  const before = revision;
  reading = (async () => {
    const rows = await invoke<NativeField[]>('pet_inventory_read');
    if (before !== revision) return;
    const next = { ...snapshot() };
    for (const { instanceId, field, value } of rows) {
      if (!getPetItem(baseItemId(instanceId)) || (field !== 'owned' && field !== 'favorite' && !META.includes(field))) continue;
      next[instanceId] = { ...next[instanceId], [field]: value };
    }
    publish(next);
  })().finally(() => { reading = undefined; });
  return reading;
}

function write(instanceId: string, field: Field, value: string) {
  if (!getPetItem(baseItemId(instanceId))) return;
  const key = `${instanceId}/${field}`;
  revision++;
  const next = { ...snapshot(), [instanceId]: { ...snapshot()[instanceId], [field]: value } };
  publish(next);
  if (!useNativeInventory()) return;
  const previous = pending.get(key) ?? Promise.resolve();
  const saving = previous.catch(() => {}).then(() =>
    invoke('pet_inventory_write', { instanceId, field, value }));
  pending.set(key, saving);
  void saving.catch((error) => console.warn('Could not sync pet inventory', error)).finally(() => {
    if (pending.get(key) === saving) pending.delete(key);
  });
}

export function unlockPetItem(id: string) {
  if (snapshot()[id]?.owned !== 'true') write(id, 'owned', 'true');
}

export function favoritePetItem(id: string) {
  write(id, 'favorite', snapshot()[id]?.favorite === 'true' ? 'false' : 'true');
}

export function savePetItemCustomization(instanceId: string, patch: PetItemCustomization) {
  for (const field of META) {
    if (patch[field] !== undefined) {
      write(instanceId, field, field === 'treeDecor' ? JSON.stringify(patch[field]) : String(patch[field]));
    }
  }
}

function readTreeDecor(json: string | undefined) {
  if (!json) return undefined;
  try { return sanitizeTreeDecorConfig(JSON.parse(json)); }
  catch { return undefined; }
}

export function applyPetItemCustomization(prop: PlacedProp, inventory = snapshot()): PlacedProp {
  const saved = inventory[prop.id];
  if (!saved) return prop;
  const { size, capColor, switchColor, facing, rotation, soundProfile, boxClosed, boxLabelText, boxLabelColor, boxTexture, treeDecor } = saved;
  const next = { ...prop };
  if (size !== undefined && Number.isFinite(Number(size))) next.size = Math.max(.5, Math.min(2, Number(size)));
  if (capColor !== undefined) next.capColor = capColor;
  if (switchColor !== undefined) next.switchColor = switchColor;
  if (facing === 'front' || facing === 'left' || facing === 'right') next.facing = facing;
  if (rotation !== undefined) next.rotation = normalizePropRotation(Number(rotation));
  if (soundProfile === 'creamy-thock' || soundProfile === 'magnetic-jade' || soundProfile === 'cherry-blue' ||
      soundProfile === 'cherry-brown' || soundProfile === 'cherry-red' || soundProfile === 'cherry-black' || soundProfile === 'topre-thock') next.soundProfile = soundProfile;
  if (boxClosed !== undefined) next.boxClosed = boxClosed === 'true' ? true : undefined;
  if (boxLabelText !== undefined) next.boxLabelText = boxLabelText.slice(0, 24);
  if (boxLabelColor !== undefined) next.boxLabelColor = boxLabelColor;
  if (boxTexture === 'kraft' || boxTexture === 'pastel-pink' || boxTexture === 'mint' ||
      boxTexture === 'dark-crate' || boxTexture === 'wood-crate') next.boxTexture = boxTexture;
  const decor = readTreeDecor(treeDecor);
  if (decor) next.treeDecor = decor;
  return next;
}

export async function migratePetInventory(props: readonly PlacedProp[], wears: readonly string[]) {
  try { await refresh(); }
  catch (error) {
    console.warn('Could not load shared pet inventory', error);
    if (useNativeInventory()) return;
  }
  for (const id of wears) unlockPetItem(id);
  for (const prop of props) {
    unlockPetItem(baseItemId(prop.id));
    for (const field of META) {
      const saved = snapshot()[prop.id]?.[field];
      const exists = field === 'treeDecor' ? readTreeDecor(saved) !== undefined : saved !== undefined;
      if (prop[field] !== undefined && !exists)
        write(prop.id, field, field === 'treeDecor' ? JSON.stringify(prop[field]) : String(prop[field]));
    }
  }
}

export function usePetInventory(): PetInventory {
  const [inventory, setInventory] = useState(snapshot);
  useEffect(() => {
    listeners.add(setInventory);
    setInventory(snapshot());
    const read = () => { void refresh().catch(() => {}); };
    if (!poll && useNativeInventory()) {
      read();
      poll = setInterval(read, 1200);
    }
    const syncWindow = (event: StorageEvent) => {
      if (event.key !== STORAGE || !event.newValue) return;
      try { state = JSON.parse(event.newValue); setInventory(snapshot()); }
      catch { /* Ignore malformed external storage. */ }
    };
    window.addEventListener('storage', syncWindow);
    return () => {
      window.removeEventListener('storage', syncWindow);
      listeners.delete(setInventory);
      if (!listeners.size && poll) { clearInterval(poll); poll = undefined; }
    };
  }, []);
  return inventory;
}
