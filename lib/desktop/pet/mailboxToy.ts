export type MailboxPhase = 'empty' | 'unavailable' | 'arrival' | 'waiting' | 'opening' | 'carrying' | 'reset';
export interface MailboxToyPoint { x: number; y: number }
export const MAILBOX_TOY_SIZE = 148;
export function fitMailboxToyPoint(point: MailboxToyPoint, area: { x: number; y: number; w: number; h: number }): MailboxToyPoint {
  const halfWidth = Math.min(MAILBOX_TOY_SIZE / 2, area.w / 2);
  const top = area.y + Math.min(MAILBOX_TOY_SIZE, area.h);
  return {
    x: Math.max(area.x + halfWidth, Math.min(area.x + area.w - halfWidth, point.x)),
    y: Math.max(top, Math.min(area.y + area.h, point.y)),
  };
}
export interface MailboxToyState {
  phase: MailboxPhase;
  at: number;
  nonce: number | null;
  remaining: boolean;
}
export const idleMailboxToy: MailboxToyState = { phase: 'empty', at: 0, nonce: null, remaining: false };
export interface MailboxToyInput {
  event: number | null;
  ready: boolean;
  hasMail: boolean;
  blocked: boolean;
  canCarry: boolean;
  nearToy: boolean;
  nearOrb: boolean;
}
export function stepMailboxToy(prev: MailboxToyState, input: MailboxToyInput, now: number): MailboxToyState {
  const settled = input.hasMail ? 'waiting' : input.ready ? 'empty' : 'unavailable';
  const go = (phase: MailboxPhase, nonce = prev.nonce, remaining = prev.remaining): MailboxToyState =>
    phase === prev.phase && nonce === prev.nonce && remaining === prev.remaining ? prev : { phase, at: now, nonce, remaining };

  // A new arrival coalesces with any old one. It never restarts a clip in motion.
  const incoming = input.event !== null && input.event !== prev.nonce;
  if (input.blocked) return go(settled, incoming ? input.event : prev.nonce, incoming || prev.remaining || prev.phase === 'arrival' || prev.phase === 'opening');
  const elapsed = now - prev.at;
  if (prev.phase === 'arrival') return elapsed >= 1900 ? go(input.canCarry ? 'opening' : 'waiting', prev.nonce, false) : prev;
  if (prev.phase === 'opening') {
    if (!input.canCarry || elapsed >= 12000) return go('reset');
    return elapsed >= 2900 && input.nearToy ? go('carrying') : prev;
  }
  if (prev.phase === 'carrying') return !input.canCarry || elapsed >= 10000 || (elapsed >= 600 && input.nearOrb) ? go('reset') : prev;
  if (prev.phase === 'reset') return elapsed >= 2900 ? go(settled) : prev;
  if (incoming || prev.remaining) return go('arrival', incoming ? input.event : prev.nonce, false);
  return go(settled);
}
