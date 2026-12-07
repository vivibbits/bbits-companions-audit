'use client';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useSkin, type DeckSkinId } from '../skins';

/**
 * Per-skin timer VFX layer. Sits over a round timer (Simple focus, DeskOrb dial) and gives each skin its own
 * motion language instead of a recolour:
 *   starlight-voyage → "orbit":  dashed orbit ring, two comets with tails, twinkling star markers.
 *   field-protocol   → "gauge":  segmented gauge, radar sweep, corner brackets, REC lamp, % readout.
 *   mochi-pop        → "squish": scalloped puffy ring that wobbles, hearts and sparkles bubbling up.
 *   atelier-*        → "blueprint": crosshair ticks and a slowly turning compass rose.
 *   seed-packet      → "stitch": stitched dashed ring.
 * Crossing 25/50/75% fires a short milestone pulse. Colours come from skin tokens only.
 * `face` is the radius (in a 0-100 box) of the visible timer face the effect wraps.
 */
export type TimerFxKind = 'orbit' | 'gauge' | 'squish' | 'blueprint' | 'stitch' | null;

export const TIMER_FX: Record<DeckSkinId, TimerFxKind> = {
  'sunlit-cloudmint': null,
  'pop-tactical': null,
  'cloudmint-breeze': null,
  // Cute themes get the squishy wobble ring and floating hearts; cool themes keep a technical style.
  'seed-packet': 'squish',
  'atelier-light': 'squish',
  'atelier-dark': 'orbit',
  'starlight-voyage': 'orbit',
  'field-protocol': 'gauge',
  'mochi-pop': 'squish',
  'cozy-paper': 'squish',
};

export function milestoneCrossed(previous: number, next: number): number | null {
  for (const mark of [25, 50, 75]) if (previous < mark && next >= mark) return mark;
  return null;
}

type Props = { percent: number; live?: boolean; face?: number; className?: string };

export function TimerThemeFx({ percent, live = false, face = 36.2, className = '' }: Props) {
  const { skinId } = useSkin();
  const kind = TIMER_FX[skinId] ?? null;
  const previous = useRef(percent);
  const [pulse, setPulse] = useState<number | null>(null);
  useEffect(() => {
    const mark = milestoneCrossed(previous.current, percent);
    previous.current = percent;
    if (mark === null) return;
    setPulse(mark);
    const timer = window.setTimeout(() => setPulse(null), 1100);
    return () => window.clearTimeout(timer);
  }, [percent]);
  if (!kind) return null;
  const clamped = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
  const headAngle = (clamped / 100) * 360;
  const style = { '--tfx-face': face, '--tfx-head': `${headAngle}deg` } as CSSProperties;
  const r = face;
  return <div className={`tfx tfx-${kind}${live ? ' is-live' : ''}${pulse ? ' is-pulse' : ''} ${className}`} style={style} aria-hidden="true" data-timer-fx={kind}>
    <svg viewBox="0 0 100 100" className="tfx-svg" focusable="false">
      {kind === 'orbit' && <>
        <circle className="tfx-orbit-ring" cx="50" cy="50" r={r + 6} />
        <circle className="tfx-orbit-ring tfx-orbit-ring-2" cx="50" cy="50" r={r + 10.5} />
        {Array.from({ length: 12 }, (_, i) => { const a = (i * 30 * Math.PI) / 180; const rr = r + 3.2; return <circle key={i} className="tfx-star" style={{ animationDelay: `${(i * 0.37) % 3}s` } as CSSProperties} cx={50 + rr * Math.sin(a)} cy={50 - rr * Math.cos(a)} r={i % 3 === 0 ? 0.9 : 0.5} />; })}
        <g className="tfx-comet tfx-comet-a"><path d={`M ${50 - 14} ${50 - (r + 6)} Q 50 ${50 - (r + 6.6)} 50 ${50 - (r + 6)}`} className="tfx-tail" /><circle cx="50" cy={50 - (r + 6)} r="1.3" className="tfx-head" /></g>
        <g className="tfx-comet tfx-comet-b"><path d={`M ${50 - 9} ${50 - (r + 10.5)} Q 50 ${50 - (r + 11)} 50 ${50 - (r + 10.5)}`} className="tfx-tail" /><circle cx="50" cy={50 - (r + 10.5)} r="0.9" className="tfx-head" /></g>
        <g className="tfx-progress-head" style={{ transform: `rotate(${headAngle}deg)` }}><circle cx="50" cy={50 - r + 1} r="1.6" className="tfx-head tfx-glow" /></g>
      </>}
      {kind === 'gauge' && <>
        {Array.from({ length: 60 }, (_, i) => { const a = (i * 6 * Math.PI) / 180; const major = i % 5 === 0; const r1 = r + 2; const r2 = r + (major ? 6 : 4); const lit = i / 60 * 100 <= clamped; return <line key={i} className={`tfx-tick${major ? ' is-major' : ''}${lit ? ' is-lit' : ''}`} x1={50 + r1 * Math.sin(a)} y1={50 - r1 * Math.cos(a)} x2={50 + r2 * Math.sin(a)} y2={50 - r2 * Math.cos(a)} />; })}
        <g className="tfx-sweep"><path d={annulusSegment(50, 50, r - 1.5, r + 6.5, 0, 40)} /><line x1="50" y1={50 - r + 1} x2="50" y2={50 - r - 6.5} className="tfx-needle" /></g>
        {[[4, 4, 1, 1], [96, 4, -1, 1], [4, 96, 1, -1], [96, 96, -1, -1]].map(([x, y, sx, sy], i) => <path key={i} className="tfx-bracket" d={`M${x} ${y + sy * 9} L${x} ${y} L${x + sx * 9} ${y}`} />)}
        <circle className="tfx-rec" cx="12" cy="88" r="1.6" />
        <text className="tfx-readout" x="88" y="90" textAnchor="end">{String(Math.round(clamped)).padStart(3, '0')}%</text>
        <text className="tfx-label" x="12" y="12">SYS.FOCUS</text>
      </>}
      {kind === 'squish' && <>
        <path className="tfx-scallop" d={scallopPath(50, 50, r + 5.5, 16, 2.2)} />
        {Array.from({ length: 7 }, (_, i) => <g key={i} className="tfx-bubble" style={{ '--i': i, animationDelay: `${i * 0.9}s` } as CSSProperties}><g transform={`translate(0 ${-(r + 7)})`}>
          {i % 2 === 0
            ? <path d="M50 46 C 48 43, 44 44, 44.6 47.4 C 45 49.6, 50 52.6, 50 52.6 C 50 52.6, 55 49.6, 55.4 47.4 C 56 44, 52 43, 50 46 Z" className="tfx-heart" />
            : <path d="M50 44 L51.4 48.6 L56 50 L51.4 51.4 L50 56 L48.6 51.4 L44 50 L48.6 48.6 Z" className="tfx-sparkle" />}
        </g></g>)}
        <g className="tfx-progress-head" style={{ transform: `rotate(${headAngle}deg)` }}><circle cx="50" cy={50 - r - 5.5} r="2.6" className="tfx-blob" /></g>
      </>}
      {kind === 'blueprint' && <>
        <circle className="tfx-bp-ring" cx="50" cy="50" r={r + 4} />
        {Array.from({ length: 24 }, (_, i) => { const a = (i * 15 * Math.PI) / 180; const r1 = r + 4; const r2 = r + (i % 6 === 0 ? 8.5 : 6); return <line key={i} className="tfx-bp-tick" x1={50 + r1 * Math.sin(a)} y1={50 - r1 * Math.cos(a)} x2={50 + r2 * Math.sin(a)} y2={50 - r2 * Math.cos(a)} />; })}
        <g className="tfx-compass"><path d={`M50 ${50 - r - 11} L51.6 ${50 - r - 6} L48.4 ${50 - r - 6} Z`} /><path d={`M50 ${50 + r + 11} L51.6 ${50 + r + 6} L48.4 ${50 + r + 6} Z`} /></g>
      </>}
      {kind === 'stitch' && <circle className="tfx-stitch" cx="50" cy="50" r={r + 4.5} />}
    </svg>
    <style>{`
.tfx{position:absolute;inset:0;pointer-events:none;z-index:4;container-type:inline-size}
.tfx-svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.tfx.tfx-orb{z-index:1;border-radius:var(--sk-radius-pill);overflow:hidden}
.tfx.tfx-orb .tfx-svg{overflow:hidden}
.tfx.tfx-orb :is(.tfx-comet,.tfx-progress-head,.tfx-label,.tfx-readout,.tfx-rec,.tfx-bracket,.tfx-bubble,.tfx-orbit-ring-2,.tfx-compass){display:none}
.tfx.is-pulse .tfx-svg{animation:tfx-pulse 1.1s cubic-bezier(.2,.8,.2,1) 1}
@keyframes tfx-pulse{0%{transform:scale(1);filter:none}30%{transform:scale(1.06);filter:drop-shadow(0 0 6px var(--sk-success))}100%{transform:scale(1);filter:none}}
.tfx-progress-head{transform-origin:50px 50px;transition:transform .9s linear}
/* orbit */
.tfx-orbit-ring{fill:none;stroke:color-mix(in srgb,var(--sk-line) 55%,transparent);stroke-width:.35;stroke-dasharray:1.2 2.4;transform-origin:50px 50px;animation:tfx-spin 60s linear infinite}
.tfx-orbit-ring-2{stroke-dasharray:.4 3.2;animation-duration:90s;animation-direction:reverse;opacity:.6}
.tfx-star{fill:var(--sk-ink);animation:tfx-twinkle 3s ease-in-out infinite}
.tfx-comet{transform-origin:50px 50px}
.tfx-comet-a{animation:tfx-spin 9s linear infinite}
.tfx-comet-b{animation:tfx-spin 14s linear infinite reverse;opacity:.75}
.tfx-comet-b .tfx-tail{transform:scaleX(-1);transform-origin:50px 0}
.tfx-tail{fill:none;stroke:var(--sk-success);stroke-opacity:.55;stroke-width:.9;stroke-linecap:round}
.tfx-head{fill:var(--sk-success);filter:drop-shadow(0 0 1.5px var(--sk-success))}
.tfx-head.tfx-glow{fill:var(--sk-ink);filter:drop-shadow(0 0 2.5px var(--sk-success)) drop-shadow(0 0 5px var(--sk-success))}
.tfx-orbit:not(.is-live) .tfx-comet{animation-play-state:paused}
/* gauge */
.tfx-tick{stroke:color-mix(in srgb,var(--sk-ink) 28%,transparent);stroke-width:.45}
.tfx-tick.is-major{stroke-width:.9}
.tfx-tick.is-lit{stroke:var(--sk-accent)}
.tfx-sweep{transform-origin:50px 50px;animation:tfx-spin 4s linear infinite}
.tfx-sweep path{fill:color-mix(in srgb,var(--sk-accent) 22%,transparent)}
.tfx-needle{stroke:var(--sk-accent);stroke-width:.6;filter:drop-shadow(0 0 1.5px var(--sk-accent))}
.tfx-gauge:not(.is-live) .tfx-sweep{opacity:0}
.tfx-bracket{fill:none;stroke:var(--sk-accent);stroke-width:.9;animation:tfx-blink 2.4s steps(2,end) infinite}
.tfx-rec{fill:var(--sk-danger);animation:tfx-blink 1.2s steps(2,end) infinite}
.tfx-gauge:not(.is-live) .tfx-rec{animation:none;opacity:.35}
.tfx-readout,.tfx-label{font:600 4.2px var(--sk-font-mono,monospace);fill:var(--sk-ink-soft);letter-spacing:.08em}
.tfx-label{font-size:3.2px}
/* squish */
.tfx-scallop{fill:none;stroke:var(--sk-success);stroke-width:1.6;stroke-linejoin:round;transform-origin:50px 50px;animation:tfx-squish 2.6s ease-in-out infinite}
.tfx-squish:not(.is-live) .tfx-scallop{animation-duration:5s}
.tfx-bubble{transform-origin:50px 50px;opacity:0;animation:tfx-rise 6.3s ease-out infinite;transform:rotate(calc(var(--i) * 51deg))}
.tfx-heart{fill:var(--sk-danger)}
.tfx-sparkle{fill:var(--sk-warn)}
.tfx-blob{fill:var(--sk-warn);stroke:var(--sk-ink);stroke-width:.5;animation:tfx-boing 1.4s cubic-bezier(.3,1.6,.5,1) infinite;transform-box:fill-box;transform-origin:center}
/* blueprint */
.tfx-bp-ring{fill:none;stroke:color-mix(in srgb,var(--sk-accent) 50%,transparent);stroke-width:.3}
.tfx-bp-tick{stroke:color-mix(in srgb,var(--sk-accent) 60%,transparent);stroke-width:.35}
.tfx-compass{transform-origin:50px 50px;animation:tfx-spin 40s linear infinite;fill:var(--sk-accent)}
/* stitch */
.tfx-stitch{fill:none;stroke:var(--sk-accent);stroke-width:.7;stroke-dasharray:2 1.6;transform-origin:50px 50px;animation:tfx-spin 80s linear infinite}
@keyframes tfx-spin{to{transform:rotate(360deg)}}
@keyframes tfx-twinkle{0%,100%{opacity:.25}50%{opacity:1}}
@keyframes tfx-blink{0%{opacity:1}100%{opacity:.25}}
@keyframes tfx-squish{0%,100%{transform:scale(1,1)}25%{transform:scale(1.035,.97)}50%{transform:scale(.97,1.035)}75%{transform:scale(1.02,.985)}}
@keyframes tfx-rise{0%{opacity:0;scale:.5}15%{opacity:1}100%{opacity:0;scale:1.15}}
.tfx-bubble > g{animation:tfx-drift 6.3s ease-out infinite;animation-delay:inherit}
@keyframes tfx-drift{from{translate:0 0}to{translate:0 -10px}}
@keyframes tfx-boing{0%,100%{transform:scale(1)}30%{transform:scale(1.35,.75)}55%{transform:scale(.85,1.2)}}
@media (prefers-reduced-motion:reduce){.tfx *,.tfx .tfx-svg{animation:none!important}.tfx-bubble{display:none}}
`}</style>
  </div>;
}

/** A closed scalloped ring: `bumps` round lobes of `depth` around radius `r`. */
export function scallopPath(cx: number, cy: number, r: number, bumps: number, depth: number) {
  const step = (Math.PI * 2) / bumps;
  let d = '';
  for (let i = 0; i < bumps; i += 1) {
    const a0 = i * step, a1 = a0 + step, am = a0 + step / 2;
    const p0 = [cx + r * Math.sin(a0), cy - r * Math.cos(a0)], p1 = [cx + r * Math.sin(a1), cy - r * Math.cos(a1)];
    const c = [cx + (r + depth * 2) * Math.sin(am), cy - (r + depth * 2) * Math.cos(am)];
    d += `${i === 0 ? `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)}` : ''} Q${c[0].toFixed(2)} ${c[1].toFixed(2)} ${p1[0].toFixed(2)} ${p1[1].toFixed(2)} `;
  }
  return `${d}Z`;
}

/** A ring segment between radii r1..r2 from angle a0 to a1 (degrees, clockwise from top). */
export function annulusSegment(cx: number, cy: number, r1: number, r2: number, a0: number, a1: number) {
  const p = (r: number, a: number) => { const t = (a * Math.PI) / 180; return `${(cx + r * Math.sin(t)).toFixed(2)} ${(cy - r * Math.cos(t)).toFixed(2)}`; };
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M${p(r2, a1)} A${r2} ${r2} 0 ${large} 0 ${p(r2, a0)} L${p(r1, a0)} A${r1} ${r1} 0 ${large} 1 ${p(r1, a1)} Z`;
}
