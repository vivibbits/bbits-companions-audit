import React from 'react';
import { INITIAL_CALL_BADGE, stepCallBadge, type CallBadgeEvent, type CallBadgeState } from '../../lib/desktop/pet/callBadge';

/**
 * A paw marker stays at the point where the shake was detected while pets answer the call.
 * The overlay is click-through so the marker never adds an interactive hit area.
 */
export interface CallCursorBadgeHandle {
  /** Called every layer tick with this frame's call signals (stepped outputs only). */
  update(nowMs: number, cursor: { x: number; y: number } | null, events: readonly CallBadgeEvent[], livePetIds: readonly string[]): void;
  /** Hide at once (layer teardown). */
  reset(): void;
}

const CALL_BADGE_SIZE = 36;
const PAW_SIZE = 25;

const HEART_PATH = 'M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.8 4.5 6.4 4.5c2 0 3.7 1.1 5.6 3.2 1.9-2.1 3.6-3.2 5.6-3.2 3.6 0 5.5 3.9 4 7.3C19.5 16.4 12 21 12 21z';
const SPARKLE_PATH = 'M12 2c.6 4.6 2.4 8.4 10 10-7.6 1.6-9.4 5.4-10 10-.6-4.6-2.4-8.4-10-10 7.6-1.6 9.4-5.4 10-10z';
const SVG_NS = 'http://www.w3.org/2000/svg';

const BADGE_CSS = `
@keyframes lq-call-ring {
  0% { transform: scale(.85); opacity: .65; }
  65%, 100% { transform: scale(1.8); opacity: 0; }
}
[data-call-ring] { animation: lq-call-ring 1.7s ease-out infinite; }
@media (prefers-reduced-motion: reduce) { [data-call-ring] { animation: none; opacity: .25; } }
`;

function reducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function animate(el: Element, frames: Keyframe[], options: KeyframeAnimationOptions): Animation | null {
  return typeof (el as HTMLElement).animate === 'function' ? (el as HTMLElement).animate(frames, options) : null;
}

/** Paw-print lure: coral-pink pads with a cream outline and a soft shadow. */
const PawSvg: React.FC = () => (
  <svg width={PAW_SIZE} height={PAW_SIZE} viewBox="0 0 28 28" aria-hidden="true"
    style={{ display: 'block', overflow: 'visible', filter: 'drop-shadow(0 2px 2.5px rgba(122, 62, 74, 0.35))' }}>
    <defs>
      <linearGradient id="lq-call-paw" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FFB3C1" />
        <stop offset="1" stopColor="#FF8E8A" />
      </linearGradient>
    </defs>
    <g fill="url(#lq-call-paw)" stroke="#FFF6E8" strokeWidth={1.8} strokeLinejoin="round">
      <path d="M14 13.2c3.6 0 7.4 3.6 7.4 7.1 0 2.7-2.1 4-4.1 4-1.5 0-2.2-.8-3.3-.8s-1.8.8-3.3.8c-2 0-4.1-1.3-4.1-4 0-3.5 3.8-7.1 7.4-7.1z" />
      <ellipse cx="5.6" cy="12.4" rx="2.5" ry="3.1" transform="rotate(-24 5.6 12.4)" />
      <ellipse cx="10.4" cy="7" rx="2.6" ry="3.3" transform="rotate(-8 10.4 7)" />
      <ellipse cx="17.6" cy="7" rx="2.6" ry="3.3" transform="rotate(8 17.6 7)" />
      <ellipse cx="22.4" cy="12.4" rx="2.5" ry="3.1" transform="rotate(24 22.4 12.4)" />
    </g>
    <g fill="#FFFFFF" opacity={0.55}>
      <ellipse cx="11.6" cy="17.6" rx="1.9" ry="1.1" transform="rotate(-25 11.6 17.6)" />
      <circle cx="9.7" cy="5.6" r="0.8" />
      <circle cx="16.9" cy="5.6" r="0.8" />
    </g>
  </svg>
);

export const CallCursorBadge = React.forwardRef<CallCursorBadgeHandle>(function CallCursorBadge(_props, ref) {
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const popRef = React.useRef<HTMLDivElement | null>(null);
  const fxRef = React.useRef<HTMLDivElement | null>(null);
  const stateRef = React.useRef<CallBadgeState>(INITIAL_CALL_BADGE);
  const posRef = React.useRef<{ x: number; y: number } | null>(null);
  const exitAnimRef = React.useRef<Animation | null>(null);

  const spawn = React.useCallback((kind: 'heart' | 'sparkle', count: number) => {
    const layer = fxRef.current;
    const pos = posRef.current;
    if (!layer || !pos || count <= 0) return;
    const reduce = reducedMotion();
    const cx = pos.x;
    const cy = pos.y;
    for (let i = 0; i < count; i++) {
      const size = kind === 'heart' ? 16 : 11;
      const el = document.createElement('span');
      el.setAttribute(kind === 'heart' ? 'data-call-heart' : 'data-call-sparkle', '');
      el.setAttribute('aria-hidden', 'true');
      let x = cx - size / 2;
      let y = cy - size / 2;
      let dx = 0;
      let dy = 0;
      if (kind === 'heart') {
        // Fan out above the badge: left, centre, right, staggered.
        const lane = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
        x += lane * 9;
        dx = lane * 10;
        dy = -30 - (i % 2) * 6;
      } else {
        const a = (i / count) * Math.PI * 2 - Math.PI / 4;
        dx = Math.cos(a) * 17;
        dy = Math.sin(a) * 17;
        if (reduce) { x += dx * 0.8; y += dy * 0.8; }
      }
      el.style.cssText = `position:absolute;left:0;top:0;width:${size}px;height:${size}px;pointer-events:none;opacity:0;` +
        `transform:translate3d(${Math.round(x)}px,${Math.round(y)}px,0);color:${kind === 'heart' ? '#FF7F96' : '#FFE29A'};` +
        'filter:drop-shadow(0 1px 1.5px rgba(122,62,74,0.35))';
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('width', String(size));
      svg.setAttribute('height', String(size));
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'currentColor');
      svg.style.display = 'block';
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', kind === 'heart' ? HEART_PATH : SPARKLE_PATH);
      if (kind === 'heart') { path.setAttribute('stroke', '#FFF6E8'); path.setAttribute('stroke-width', '2'); }
      svg.appendChild(path);
      el.appendChild(svg);
      layer.appendChild(el);
      const base = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
      const frames: Keyframe[] = reduce
        ? [{ transform: base, opacity: 0 }, { transform: base, opacity: 1, offset: 0.3 }, { transform: base, opacity: 0 }]
        : kind === 'heart'
          ? [
            { transform: `${base} scale(0.4)`, opacity: 0 },
            { transform: `${base} translate3d(0,-6px,0) scale(1)`, opacity: 1, offset: 0.25 },
            { transform: `${base} translate3d(${dx}px,${dy}px,0) scale(0.85)`, opacity: 0 },
          ]
          : [
            { transform: `${base} scale(0.2)`, opacity: 0 },
            { transform: `${base} translate3d(${dx * 0.6}px,${dy * 0.6}px,0) scale(1)`, opacity: 1, offset: 0.35 },
            { transform: `${base} translate3d(${dx}px,${dy}px,0) scale(0.3) rotate(45deg)`, opacity: 0 },
          ];
      const duration = kind === 'heart' ? 1100 + i * 120 : 520;
      const anim = animate(el, frames, { duration, delay: kind === 'heart' ? i * 90 : 0, easing: 'ease-out', fill: 'forwards' });
      if (anim) anim.onfinish = () => el.remove();
      else window.setTimeout(() => el.remove(), duration);
    }
  }, []);

  const hide = React.useCallback(() => {
    exitAnimRef.current?.cancel();
    exitAnimRef.current = null;
    if (rootRef.current) { rootRef.current.style.display = 'none'; rootRef.current.dataset.state = 'hidden'; }
  }, []);

  React.useImperativeHandle(ref, () => ({
    update(nowMs, cursor, events, livePetIds) {
      const root = rootRef.current;
      const pop = popRef.current;
      const started = Boolean(cursor && events.some(event => event.signal === 'start'));
      if (cursor && started) posRef.current = { x: cursor.x, y: cursor.y };
      const { state, actions } = stepCallBadge(stateRef.current, events, livePetIds, nowMs);
      stateRef.current = state;
      if (!root || !pop) return;
      const pos = posRef.current;
      if (pos && started) {
        root.style.transform = `translate3d(${Math.round(pos.x)}px, ${Math.round(pos.y)}px, 0)`;
      }
      const reduce = reducedMotion();
      if ((actions.show || started) && pos) {
        exitAnimRef.current?.cancel();
        exitAnimRef.current = null;
        root.style.display = 'block';
        root.dataset.state = 'shown';
        animate(pop, reduce
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
            { transform: 'scale(0.3)', opacity: 0 },
            { transform: 'scale(1.18)', opacity: 1, offset: 0.6 },
            { transform: 'scale(1)', opacity: 1 },
          ], { duration: reduce ? 200 : 280, easing: 'cubic-bezier(.2,.9,.3,1.3)', fill: 'forwards' });
        if (!reduce) spawn('sparkle', 5);
      }
      if (actions.hearts) spawn('heart', Math.min(6, actions.hearts));
      if (actions.exit) {
        root.dataset.state = 'leaving';
        const anim = animate(pop, actions.exit === 'pop' && !reduce
          ? [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.28)', opacity: 1, offset: 0.35 }, { transform: 'scale(0)', opacity: 0 }]
          : [{ opacity: 1 }, { opacity: 0 }], { duration: actions.exit === 'pop' ? 300 : 420, easing: 'ease-in', fill: 'forwards' });
        if (anim) {
          exitAnimRef.current = anim;
          anim.onfinish = () => {
            if (exitAnimRef.current !== anim) return;
            exitAnimRef.current = null;
            root.style.display = 'none';
            root.dataset.state = 'hidden';
          };
        } else {
          root.style.display = 'none';
          root.dataset.state = 'hidden';
        }
      }
    },
    reset() {
      stateRef.current = INITIAL_CALL_BADGE;
      posRef.current = null;
      hide();
      fxRef.current?.replaceChildren();
    },
  }), [hide, spawn]);

  return (
    <>
      <style>{BADGE_CSS}</style>
      <div ref={fxRef} data-call-badge-fx="" aria-hidden="true"
        style={{ position: 'absolute', inset: 0, zIndex: 150001, pointerEvents: 'none', overflow: 'visible' }} />
      <div ref={rootRef} data-call-badge="" data-state="hidden" aria-hidden="true"
        style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, zIndex: 150000, pointerEvents: 'none', display: 'none', willChange: 'transform', overflow: 'visible' }}>
        <div ref={popRef} style={{ position: 'absolute', left: -CALL_BADGE_SIZE / 2, top: -CALL_BADGE_SIZE / 2, width: CALL_BADGE_SIZE, height: CALL_BADGE_SIZE }}>
          <div data-call-ring="" style={{ position: 'absolute', inset: 0, borderRadius: '50%',
            border: '2px solid var(--sk-accent, #ff8e8a)', boxSizing: 'border-box' }} />
          <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: '50%', background: 'var(--sk-surface, #fff6e8)',
            border: '2px solid var(--sk-accent, #ff8e8a)', boxSizing: 'border-box', boxShadow: '0 3px 8px rgba(122,62,74,0.35)',
            display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <PawSvg />
          </div>
        </div>
      </div>
    </>
  );
});
