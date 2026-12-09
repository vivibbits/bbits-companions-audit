import type { UsageBloomProviderId } from './usageBloomLocal';

export const BLOOM_PROVIDERS: ReadonlyArray<{id: UsageBloomProviderId; label: string}> = [
  { id:'claude', label:'Claude' }, { id:'codex', label:'Codex' }, { id:'agy', label:'AGY' },
  { id:'hermes', label:'Hermes' }, { id:'grok', label:'Grok' },
];
const defaults = BLOOM_PROVIDERS.map(({id}) => id);
const key = 'lifequest.dev.usage-bloom.providers.v1';
const changed = 'lifequest-usage-bloom-provider-selection';

export function normalizeBloomProviders(selection: unknown): UsageBloomProviderId[] {
  if (!Array.isArray(selection)) return defaults.slice();
  const filtered = defaults.filter(id => selection.includes(id));
  return filtered.length ? filtered : defaults.slice();
}

export function readBloomProviders() {
  try { return normalizeBloomProviders(JSON.parse(window.localStorage.getItem(key) ?? 'null')); }
  catch { return defaults.slice(); }
}

export function toggleBloomProvider(ids: readonly UsageBloomProviderId[], id: UsageBloomProviderId) {
  if (ids.length === 1 && ids[0] === id) return [...ids];
  return normalizeBloomProviders(ids.includes(id) ? ids.filter(x => x !== id) : [...ids,id]);
}

export function nextBloomView(current: UsageBloomProviderId | null, ids: readonly UsageBloomProviderId[]) {
  return current === null ? ids[0] ?? null : ids[ids.indexOf(current)+1] ?? null;
}

export function selectBloomProvider(id: UsageBloomProviderId) {
  const ids = toggleBloomProvider(readBloomProviders(), id);
  try { window.localStorage.setItem(key,JSON.stringify(ids)); }
  catch { return ids; }
  window.dispatchEvent(new Event(changed));
  return ids;
}

export function subscribeBloomProviders(listener: () => void) {
  const changedElsewhere = (event: StorageEvent) => { if (event.key === key || event.key === null) listener(); };
  window.addEventListener(changed,listener);
  window.addEventListener('storage',changedElsewhere);
  return () => {
    window.removeEventListener(changed,listener);
    window.removeEventListener('storage',changedElsewhere);
  };
}
