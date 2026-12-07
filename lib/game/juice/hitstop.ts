import { HITSTOP_ATTR } from './types';

let frozenUntil = 0;
let clearTimer: ReturnType<typeof setTimeout> | null = null;

function clearWhenDue(): void {
  if (typeof document === 'undefined') {
    clearTimer = null;
    frozenUntil = 0;
    return;
  }

  const remaining = frozenUntil - Date.now();
  if (remaining > 0) {
    clearTimer = setTimeout(clearWhenDue, remaining);
    return;
  }

  document.documentElement.removeAttribute(HITSTOP_ATTR);
  clearTimer = null;
  frozenUntil = 0;
}

export function runHitstop(ms: number): void {
  if (typeof document === 'undefined' || !Number.isFinite(ms) || ms <= 0) {
    return;
  }

  document.documentElement.setAttribute(HITSTOP_ATTR, '');

  const deadline = Date.now() + ms;
  if (deadline <= frozenUntil) {
    return;
  }

  frozenUntil = deadline;
  if (clearTimer !== null) {
    clearTimeout(clearTimer);
  }
  clearTimer = setTimeout(clearWhenDue, ms);
}

export function isFrozen(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.documentElement.hasAttribute(HITSTOP_ATTR)
  );
}
