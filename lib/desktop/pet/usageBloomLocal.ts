import { invoke } from '@tauri-apps/api/core';

export type UsageBloomProviderId = 'claude' | 'codex' | 'agy' | 'hermes' | 'grok';
export type UsageBloomWindow = { label: string; remainingPercent: number; resetAt: number | null };
type TimedWindows = { observedAt: number; windows: UsageBloomWindow[] };
type CodexReading = TimedWindows & { schema: 1 };
export type UsageBloomReading = { schema: 2; providers: (TimedWindows & { id: UsageBloomProviderId })[] };
type Listener = (reading: UsageBloomReading | null) => void;
const MAX_AGE = 30 * 60 * 1000;
const listeners = new Set<Listener>();
let interval: number | undefined;
let pending = false;
let current: UsageBloomReading | null = null;

function usableWindows(reading: TimedWindows | null, now: number) {
  return reading && now >= reading.observedAt && now - reading.observedAt <= MAX_AGE
    ? reading.windows.filter(w => w.resetAt == null || w.resetAt > now) : [];
}

export function usableUsageBloomProviders(reading: UsageBloomReading | null, now = Date.now()) {
  const providers: Partial<Record<UsageBloomProviderId, UsageBloomWindow[]>> = {};
  for (const provider of reading?.providers ?? []) {
    const fresh = usableWindows(provider, now);
    if (fresh.length) providers[provider.id] = fresh;
  }
  return providers;
}

export function usageBloomFiveHour(windows: readonly UsageBloomWindow[]) {
  const matching = windows.filter(w => /\b5[\s-]*hours?\b|\b5h\b|\bfive[\s-]*hours?\b|\b300[\s-]*min/i.test(w.label));
  return matching.length ? Math.min(...matching.map(w => w.remainingPercent)) : null;
}

export function usableCodexWindows(reading: CodexReading | null, now = Date.now()) {
  return usableWindows(reading, now);
}

async function refresh() {
  if (pending) return;
  pending = true;
  try {
    const result = await invoke<UsageBloomReading | null>('read_usage_bloom_quotas').catch(() => null);
    // Older Agent Companions released a Codex-only projection. Preserve it until
    // an updated writer publishes v2, but never merge it with a v2 outage.
    const legacy = result ? null : await invoke<CodexReading | null>('read_usage_bloom_codex').catch(() => null);
    current = result ?? (legacy ? { schema: 2, providers: [{ id: 'codex', observedAt: legacy.observedAt, windows: legacy.windows }] } : null);
    listeners.forEach(listener => listener(current));
  } finally {
    pending = false;
  }
}

export function subscribeUsageBloomQuotas(listener: Listener) {
  listeners.add(listener);
  listener(current);
  if (interval == null) {
    void refresh();
    interval = window.setInterval(() => void refresh(), 10000);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size && interval != null) {
      window.clearInterval(interval);
      interval = undefined;
      current = null;
    }
  };
}

export function subscribeUsageBloomCodex(listener: (reading: CodexReading | null) => void) {
  return subscribeUsageBloomQuotas(reading => {
    const codex = reading?.providers.find(p => p.id === 'codex');
    listener(codex ? { schema: 1, observedAt: codex.observedAt, windows: codex.windows } : null);
  });
}
