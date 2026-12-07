import { useRef } from 'react';

/**
 * Progress of the current focus block. Adding time or setting the remaining time (remaining jumps up) starts a
 * fresh block, so the ring refills to 100% and drains from there instead of showing a half-drained session.
 * Returns elapsed percent (0 = full ring) and the block length in seconds.
 */
export function useFocusBlock(remainingSeconds: number, plannedSeconds: number) {
  const seconds = Math.max(0, Math.floor(Number.isFinite(remainingSeconds) ? remainingSeconds : 0));
  const block = useRef({ total: Math.max(1, plannedSeconds || seconds), last: seconds });
  if (seconds > block.current.last + 1) block.current.total = Math.max(1, seconds);
  if (block.current.total < seconds) block.current.total = seconds;
  block.current.last = seconds;
  return { percent: Math.min(100, Math.max(0, (1 - seconds / block.current.total) * 100)), blockSeconds: block.current.total };
}
