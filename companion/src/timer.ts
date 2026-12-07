export const DEFAULT_MINUTES = 25;
const MAX_MINUTES = 180;

export interface Countdown {
  minutes: number;
  remainingMs: number;
  deadline: number | null;
  phase: 'ready' | 'running' | 'paused' | 'finished';
}

export function createCountdown(minutes = DEFAULT_MINUTES): Countdown {
  const duration = Number.isFinite(minutes) ? Math.max(1, Math.min(MAX_MINUTES, Math.round(minutes))) : DEFAULT_MINUTES;
  return { minutes: duration, remainingMs: duration * 60_000, deadline: null, phase: 'ready' };
}

export function countdownAt(timer: Countdown, now: number): Countdown {
  if (timer.deadline === null || now < timer.deadline) return timer;
  return { ...timer, remainingMs: 0, deadline: null, phase: 'finished' };
}

export function remainingSeconds(timer: Countdown, now: number): number {
  const remainingMs = timer.deadline === null ? timer.remainingMs : timer.deadline - now;
  return Math.ceil(Math.max(0, Math.min(timer.minutes * 60_000, remainingMs)) / 1_000);
}

export function toggleCountdown(timer: Countdown, now: number): Countdown {
  const current = countdownAt(timer, now);
  if (current.phase === 'running' && current.deadline !== null) {
    return { ...current, remainingMs: Math.min(current.remainingMs, current.deadline - now), deadline: null, phase: 'paused' };
  }
  const next = current.phase === 'finished' ? createCountdown(current.minutes) : current;
  return { ...next, deadline: now + next.remainingMs, phase: 'running' };
}

export function restoreCountdown(value: string | null): Countdown {
  if (!value) return createCountdown();
  try {
    const saved: Partial<Countdown> | null = JSON.parse(value);
    if (!saved || typeof saved.minutes !== 'number') return createCountdown();
    const fresh = createCountdown(saved.minutes);
    if (saved.phase === 'finished') return { ...fresh, remainingMs: 0, phase: 'finished' };
    if (saved.phase !== 'paused' && saved.phase !== 'running') return fresh;
    if (typeof saved.remainingMs !== 'number' || !Number.isFinite(saved.remainingMs) || saved.remainingMs <= 0) return fresh;
    const remainingMs = Math.min(saved.remainingMs, fresh.remainingMs);
    if (saved.phase === 'paused') return { ...fresh, remainingMs, phase: 'paused' };
    if (typeof saved.deadline !== 'number' || !Number.isFinite(saved.deadline)) return fresh;
    return { ...fresh, remainingMs, deadline: saved.deadline, phase: 'running' };
  } catch {
    return createCountdown();
  }
}

export function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
