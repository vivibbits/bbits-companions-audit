const LEGACY_DATABASE = 'lifequest-companion-packs';
const MIGRATION_KEY = 'lifequest-companion-public-upgrade-v1';
const COLLECTIONS_MIGRATION_KEY = 'lifequest-companion-public-collections-upgrade-v1';
const PET_SETTINGS_KEY = 'lifequest-companion-pet-settings-v1';
const MAX_PETS = 4;

type LegacyPackKind = 'pet' | 'item';

interface LegacyPack {
  kind: LegacyPackKind;
  file: Blob;
  filename: string;
}

interface LegacyPetRecord {
  id: string;
  pack?: LegacyPack;
}

export interface LegacyCollectionItem {
  name: string;
  pack: LegacyPack;
}

export interface LegacyCollection {
  name: string;
  items: readonly LegacyCollectionItem[];
}

interface LegacyLibrary {
  active: LegacyPack[];
  pets: LegacyPetRecord[];
  collections: LegacyCollection[];
  exists: boolean;
}

export interface LegacyRosterEntry {
  id: string;
  kind: string;
  primary: boolean;
  size?: number;
}

export interface LegacyPetPreferences {
  scale?: number;
  followCursor?: boolean;
  perchOnWindows?: boolean;
  quiet?: boolean;
  needs?: boolean;
  sounds?: boolean;
  soundVolume?: number;
  petsPlayTogether?: boolean;
  rested?: boolean;
}

interface MigrationOptions {
  install: (id: string, file: Blob, filename: string, kind: LegacyPackKind) => Promise<string | null>;
  restoreRoster: (pets: readonly LegacyRosterEntry[], preferences: LegacyPetPreferences) => Promise<void>;
  installCollection?: (collectionName: string, items: readonly LegacyCollectionItem[]) => Promise<void>;
}

let migrationInFlight: Promise<void> | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isPack(value: unknown, kind?: LegacyPackKind): value is LegacyPack {
  if (!isRecord(value)) return false;
  const file = value.file as Blob | undefined;
  return (value.kind === 'pet' || value.kind === 'item') && (!kind || value.kind === kind) &&
    typeof value.filename === 'string' && value.filename.trim().length > 0 && value.filename.length <= 255 &&
    Boolean(file && typeof file.arrayBuffer === 'function' && typeof file.size === 'number');
}

function stablePetId(legacyId: string): string {
  let hash = 2166136261;
  for (let index = 0; index < legacyId.length; index++) {
    hash = Math.imul(hash ^ legacyId.charCodeAt(index), 16777619);
  }
  return `legacy-${(hash >>> 0).toString(36)}`;
}

function validSize(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(2, Math.max(0.5, value)) * 100) / 100
    : undefined;
}

function readPreferences(): LegacyPetPreferences {
  try {
    const saved = JSON.parse(localStorage.getItem(PET_SETTINGS_KEY) ?? 'null');
    if (!isRecord(saved)) return {};
    const result: LegacyPetPreferences = {};
    for (const key of ['followCursor', 'perchOnWindows', 'quiet', 'needs', 'sounds', 'petsPlayTogether', 'rested'] as const) {
      if (typeof saved[key] === 'boolean') result[key] = saved[key];
    }
    if (typeof saved.scale === 'number' && Number.isFinite(saved.scale)) result.scale = Math.min(1.25, Math.max(0.5, saved.scale));
    if (typeof saved.soundVolume === 'number' && Number.isFinite(saved.soundVolume)) result.soundVolume = Math.min(1, Math.max(0, saved.soundVolume));
    return result;
  } catch {
    return {};
  }
}

function readLegacyLibrary(): Promise<LegacyLibrary> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(LEGACY_DATABASE);
    let missingDatabase = false;
    request.onerror = () => {
      if (missingDatabase && request.error?.name === 'AbortError') {
        resolve({ active: [], pets: [], collections: [], exists: false });
        return;
      }
      reject(request.error ?? new Error('Could not read the existing Companion library.'));
    };
    request.onupgradeneeded = event => {
      if ((event as IDBVersionChangeEvent).oldVersion !== 0) return;
      missingDatabase = true;
      request.transaction?.abort();
    };
    request.onsuccess = () => {
      const database = request.result;
      const storeNames = database.objectStoreNames;
      const hasActive = storeNames.contains('active');
      const hasPets = storeNames.contains('pets');
      const hasCollections = storeNames.contains('collections');
      if (!hasActive && !hasPets && !hasCollections) {
        database.close();
        resolve({ active: [], pets: [], collections: [], exists: false });
        return;
      }
      const names: string[] = [];
      if (hasActive) names.push('active');
      if (hasPets) names.push('pets');
      if (hasCollections) names.push('collections');
      const transaction = database.transaction(names, 'readonly');
      const activeRequest = hasActive ? transaction.objectStore('active').getAll() : undefined;
      const petsRequest = hasPets ? transaction.objectStore('pets').getAll() : undefined;
      const collectionsRequest = hasCollections ? transaction.objectStore('collections').getAll() : undefined;
      transaction.oncomplete = () => {
        database.close();
        resolve({
          active: (activeRequest?.result ?? []).filter((entry: unknown) => isPack(entry) && isPack(entry, entry.kind)),
          pets: (petsRequest?.result ?? []).filter((entry: unknown) => isRecord(entry) && typeof entry.id === 'string'),
          collections: (collectionsRequest?.result ?? []).map(validateCollection),
          exists: true,
        });
      };
      transaction.onabort = () => {
        const error = transaction.error ?? new Error('Could not read the existing Companion library.');
        database.close();
        reject(error);
      };
    };
  });
}

function validateCollection(value: unknown): LegacyCollection {
  if (!isRecord(value) || typeof value.name !== 'string' || !value.name.trim() || !Array.isArray(value.items)) {
    throw new Error('An existing Companion item collection is invalid.');
  }
  const items = value.items.map(item => {
    if (!isRecord(item) || typeof item.name !== 'string' || !isPack(item.pack, 'item')) {
      throw new Error('An existing Companion item collection contains an invalid item.');
    }
    return { name: item.name, pack: item.pack };
  });
  return { name: value.name, items };
}

function getPrimarySize(): number | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(PET_SETTINGS_KEY) ?? 'null');
    return isRecord(saved) ? validSize(saved.petSize) : undefined;
  } catch {
    return undefined;
  }
}

function getPetSize(id: string): number | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(PET_SETTINGS_KEY) ?? 'null');
    return isRecord(saved) && isRecord(saved.petSizes) ? validSize(saved.petSizes[id]) : undefined;
  } catch {
    return undefined;
  }
}

async function runMigration({ install, restoreRoster, installCollection }: MigrationOptions): Promise<void> {
  let migrationComplete = false;
  try {
    migrationComplete = localStorage.getItem(MIGRATION_KEY)?.startsWith('complete') ?? false;
  } catch {
    // Migration still works when persistent storage is unavailable for this page.
  }

  const collectionsComplete = isCollectionMigrationComplete();
  if (migrationComplete && (!installCollection || collectionsComplete)) return;

  const library = await readLegacyLibrary();

  if (!migrationComplete) {
    const activePet = library.active.find(pack => pack.kind === 'pet');
    const activeItem = library.active.find(pack => pack.kind === 'item');
    const roster: LegacyRosterEntry[] = [];
    const primarySize = getPrimarySize();

    if (activePet) {
      const kind = await install('legacy-active-pet', activePet.file, activePet.filename, 'pet');
      if (!kind) throw new Error('The saved Companion pet could not be installed.');
      roster.push({ id: 'pet-1', kind, primary: true, ...(primarySize === undefined ? {} : { size: primarySize }) });
    }

    if (activeItem) {
      const kind = await install('legacy-active-item', activeItem.file, activeItem.filename, 'item');
      if (kind !== null) throw new Error('The saved Companion item could not be installed.');
    }

    const extraCapacity = MAX_PETS - 1;
    for (const record of library.pets.slice(0, extraCapacity)) {
      const id = stablePetId(record.id);
      let kind = 'little-vivi';
      if (record.pack !== undefined) {
        if (!isPack(record.pack, 'pet')) throw new Error('An existing Companion pet has an invalid saved pack.');
        const importedKind = await install(`legacy-roster-${id}`, record.pack.file, record.pack.filename, 'pet');
        if (!importedKind) throw new Error('An existing Companion pet could not be restored.');
        kind = importedKind;
      }
      const size = getPetSize(record.id);
      roster.push({ id, kind, primary: false, ...(size === undefined ? {} : { size }) });
    }

    const preferences = readPreferences();
    if (roster.length || Object.keys(preferences).length) await restoreRoster(roster, preferences);
    writeMigrationMarker(MIGRATION_KEY, library.exists ? 'complete' : 'complete-empty');
  }

  if (installCollection && !collectionsComplete) {
    for (const collection of library.collections) {
      await installCollection(collection.name, collection.items);
    }
    writeMigrationMarker(COLLECTIONS_MIGRATION_KEY, library.exists ? 'complete' : 'complete-empty');
  }
}

function isCollectionMigrationComplete(): boolean {
  try {
    return localStorage.getItem(COLLECTIONS_MIGRATION_KEY)?.startsWith('complete') ?? false;
  } catch {
    return false;
  }
}

function writeMigrationMarker(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Deterministic IDs keep a retry safe if persistent storage is unavailable.
  }
}

/** Imports the old Companion library once while leaving its IndexedDB database intact. */
export function migrateLegacyCompanion(options: MigrationOptions): Promise<void> {
  if (migrationInFlight) return migrationInFlight;
  migrationInFlight = runMigration(options).finally(() => { migrationInFlight = undefined; });
  return migrationInFlight;
}
