/**
 * Themed juice: every skin gets its own particle shapes, palettes, celebration "moments" and sounds,
 * and the moment is drawn at random (never the same one twice in a row, with a rare golden variant)
 * so finishing tasks keeps feeling a little unexpected.
 *
 * Moments are small DOM overlays animated by CSS injected once; they never block input and respect
 * prefers-reduced-motion (the caller skips visuals). Sounds are synthesised with WebAudio so they work
 * offline and ship no audio files.
 */
import type { JuiceOrigin, JuiceTier } from './types';

export type ParticleShape = 'square' | 'circle' | 'star' | 'diamond' | 'heart' | 'shard' | 'ring';

export interface ThemeFlavor {
  id: string;
  shapes: readonly ParticleShape[];
  palette: readonly string[];
  rarePalette: readonly string[];
  moments: readonly string[];
  rareMoment: string;
  /** Short words shown by text moments. */
  words: readonly string[];
}

export const THEME_FLAVORS: Record<string, ThemeFlavor> = {
  'sunlit-cloudmint': { id: 'sunlit-cloudmint', shapes: ['circle', 'heart', 'star'], palette: ['#3ac6a2', '#f6b73c', '#fafdff', '#38aef8'], rarePalette: ['#f6b73c', '#fff4d9', '#ffffff'], moments: ['petals', 'bubbles', 'rainbow'], rareMoment: 'golden-bloom', words: ['Lovely!', 'Nice!', 'Sweet!', 'Fresh!'] },
  'cloudmint-breeze': { id: 'cloudmint-breeze', shapes: ['circle', 'heart', 'circle', 'star'], palette: ['#7fe0c6', '#ffd66b', '#ffffff', '#9fd7ff'], rarePalette: ['#ffd66b', '#fff0a8', '#ffffff'], moments: ['petals', 'bubbles', 'rainbow'], rareMoment: 'golden-bloom', words: ['Lovely!', 'Nice!', 'Sweet!', 'Fresh!'] },
  'seed-packet': { id: 'seed-packet', shapes: ['square', 'circle'], palette: ['#c0331e', '#1c5a44', '#f1d9a8'], rarePalette: ['#e0a82e', '#fff0c2'], moments: ['stamp', 'sprout'], rareMoment: 'golden-bloom', words: ['Sown!', 'Grown!'] },
  'atelier-light': { id: 'atelier-light', shapes: ['square', 'diamond'], palette: ['#1560c8', '#d03424', '#ffffff'], rarePalette: ['#ffd24a', '#ffffff'], moments: ['scan', 'stamp'], rareMoment: 'golden-bloom', words: ['Drafted', 'Signed'] },
  'atelier-dark': { id: 'atelier-dark', shapes: ['square', 'diamond'], palette: ['#28d6e2', '#ff5a43', '#ffffff'], rarePalette: ['#ffd24a', '#ffffff'], moments: ['scan', 'stamp'], rareMoment: 'golden-bloom', words: ['Drafted', 'Signed'] },
  'starlight-voyage': { id: 'starlight-voyage', shapes: ['star', 'diamond', 'circle'], palette: ['#5fe3ff', '#eef2fb', '#9d86ff', '#bfe9ff'], rarePalette: ['#f1c56c', '#fff0c2', '#ffffff'], moments: ['comet', 'constellation', 'supernova'], rareMoment: 'golden-nova', words: ['Stellar', 'Warp complete', 'Course set', 'Starlit'] },
  'field-protocol': { id: 'field-protocol', shapes: ['shard', 'square', 'square'], palette: ['#ffd60a', '#eceae4', '#7c8088'], rarePalette: ['#ffd60a', '#ffffff', '#ff5d5d'], moments: ['stamp', 'scan', 'lockon'], rareMoment: 'golden-stamp', words: ['TASK CLEARED', 'OBJECTIVE MET', 'SECTOR SECURE', 'CONFIRMED'] },
  'mochi-pop': { id: 'mochi-pop', shapes: ['heart', 'circle', 'star'], palette: ['#ff8fab', '#ffd75e', '#5fae4a', '#bfe6ff', '#ffffff'], rarePalette: ['#ffd75e', '#ffe9a8', '#ff8fab'], moments: ['boing', 'hearts', 'pop'], rareMoment: 'golden-boing', words: ['Yay!', 'Mochi!', 'Boing!', 'So good!', 'Squish!'] },
  'cozy-paper': { id: 'cozy-paper', shapes: ['heart', 'circle', 'star'], palette: ['#ff8e8a', '#ffe0db', '#c9deb9', '#fff6e8', '#9fd8f2'], rarePalette: ['#ffd75e', '#fff0c2', '#ff8e8a'], moments: ['petals', 'hearts', 'pop'], rareMoment: 'golden-bloom', words: ['Lovely!', 'Well done!', 'Cozy!', 'So good!'] },
};

/** Tiers that earn a full moment; ticks only get flavoured particles and sound. */
const MOMENT_TIERS: ReadonlySet<JuiceTier> = new Set<JuiceTier>(['strike', 'break', 'drop']);
const RARE_CHANCE = 0.12;
const lastMoment: Record<string, string> = {};

export function currentSkin(): string {
  if (typeof document === 'undefined') return 'cloudmint-breeze';
  return document.documentElement.dataset.skin || 'cloudmint-breeze';
}

export function flavorFor(skin: string = currentSkin()): ThemeFlavor {
  return THEME_FLAVORS[skin] ?? THEME_FLAVORS['cloudmint-breeze'];
}

export interface MomentPick { moment: string; rare: boolean; word: string }

/** Random moment for a tier; never repeats the previous one for that skin; drops are always rare. */
export function pickMoment(flavor: ThemeFlavor, tier: JuiceTier, random: () => number = Math.random): MomentPick | null {
  if (!MOMENT_TIERS.has(tier)) return null;
  const rare = tier === 'drop' || random() < RARE_CHANCE;
  const word = flavor.words[Math.floor(random() * flavor.words.length)] ?? '';
  if (rare) return { moment: flavor.rareMoment, rare: true, word };
  const options = flavor.moments.filter(m => m !== lastMoment[flavor.id]);
  const pool = options.length > 0 ? options : flavor.moments;
  const moment = pool[Math.floor(random() * pool.length)] ?? flavor.moments[0];
  lastMoment[flavor.id] = moment;
  return { moment, rare: false, word };
}

const STYLE_ID = 'lq-theme-moment-style';
const CSS = `
.lqm{position:fixed;left:0;top:0;pointer-events:none;z-index:2147483645;transform:translate(-50%,-50%)}
.lqm *{pointer-events:none}
.lqm-word{position:absolute;left:50%;top:-46px;transform:translateX(-50%);white-space:nowrap;font:800 16px/1 var(--sk-font-display,system-ui);letter-spacing:.04em;color:var(--sk-ink,#fff);padding:7px 14px;border-radius:var(--sk-radius-pill,999px);background:var(--sk-surface-raised,#fff);border:1px solid var(--sk-line,#999);box-shadow:var(--sk-shadow-2,0 6px 16px rgba(0,0,0,.3));animation:lqm-word 1.1s cubic-bezier(.2,.9,.2,1) forwards}
@keyframes lqm-word{0%{opacity:0;transform:translate(-50%,10px) scale(.6)}25%{opacity:1;transform:translate(-50%,-4px) scale(1.08)}70%{opacity:1;transform:translate(-50%,-10px) scale(1)}100%{opacity:0;transform:translate(-50%,-22px) scale(.96)}}
.lqm.is-rare .lqm-word{color:var(--sk-on-warn,#000);background:var(--sk-warn,#ffd66b);border-color:transparent;font-size:19px}
/* starlight */
.lqm-comet{position:absolute;left:-140px;top:-2px;width:180px;height:3px;border-radius:3px;background:linear-gradient(90deg,transparent,#5fe3ff 70%,#fff);box-shadow:0 0 12px #5fe3ff;animation:lqm-comet .7s cubic-bezier(.3,.7,.2,1) forwards;transform:rotate(-24deg)}
@keyframes lqm-comet{from{transform:translateX(-160px) rotate(-24deg);opacity:0}30%{opacity:1}to{transform:translateX(220px) rotate(-24deg);opacity:0}}
.lqm-ring{position:absolute;left:50%;top:50%;width:20px;height:20px;margin:-10px;border-radius:50%;border:2px solid #5fe3ff;box-shadow:0 0 18px #5fe3ff,inset 0 0 12px #5fe3ff;animation:lqm-ring .8s cubic-bezier(.1,.8,.2,1) forwards}
.lqm-ring.is-2{animation-delay:.12s;border-color:#9d86ff;box-shadow:0 0 18px #9d86ff}
@keyframes lqm-ring{from{transform:scale(.2);opacity:1}to{transform:scale(9);opacity:0}}
.lqm-const{position:absolute;left:-80px;top:-60px;width:160px;height:120px;overflow:visible}
.lqm-const line{stroke:#bfe9ff;stroke-width:1;stroke-dasharray:80;stroke-dashoffset:80;animation:lqm-draw .7s ease-out forwards}
.lqm-const circle{fill:#fff;filter:drop-shadow(0 0 4px #5fe3ff);animation:lqm-pop .5s cubic-bezier(.3,1.6,.5,1) both}
.lqm-const{animation:lqm-fade 1.3s ease-in forwards}
@keyframes lqm-draw{to{stroke-dashoffset:0}}
/* field */
.lqm-stamp{position:absolute;left:50%;top:-30px;transform:translate(-50%,-50%) rotate(-8deg);padding:8px 14px;border:3px solid #ffd60a;color:#ffd60a;font:800 16px/1 "JetBrains Mono",monospace;letter-spacing:.14em;background:rgba(21,23,27,.88);white-space:nowrap;animation:lqm-stamp .95s cubic-bezier(.2,1.4,.4,1) forwards;clip-path:polygon(0 0,calc(100% - 8px) 0,100% 8px,100% 100%,8px 100%,0 calc(100% - 8px))}
@keyframes lqm-stamp{0%{opacity:0;transform:translate(-50%,-50%) rotate(-8deg) scale(2.4)}18%{opacity:1;transform:translate(-50%,-50%) rotate(-8deg) scale(.94)}26%{transform:translate(-50%,-50%) rotate(-8deg) scale(1)}80%{opacity:1}100%{opacity:0;transform:translate(-50%,-50%) rotate(-8deg) scale(1)}}
.lqm-scanline{position:fixed;left:0;right:0;top:0;height:3px;background:#ffd60a;box-shadow:0 0 16px #ffd60a,0 0 60px rgba(255,214,10,.5);animation:lqm-scan .75s cubic-bezier(.5,0,.5,1) forwards}
@keyframes lqm-scan{from{transform:translateY(0);opacity:1}to{transform:translateY(100vh);opacity:.2}}
.lqm-lock{position:absolute;left:50%;top:50%;width:80px;height:80px;margin:-40px;animation:lqm-lock .8s cubic-bezier(.2,.9,.2,1) forwards}
.lqm-lock i{position:absolute;width:18px;height:18px;border:3px solid #ffd60a}
.lqm-lock i:nth-child(1){left:0;top:0;border-right:0;border-bottom:0}.lqm-lock i:nth-child(2){right:0;top:0;border-left:0;border-bottom:0}.lqm-lock i:nth-child(3){left:0;bottom:0;border-right:0;border-top:0}.lqm-lock i:nth-child(4){right:0;bottom:0;border-left:0;border-top:0}
@keyframes lqm-lock{0%{transform:scale(2.4) rotate(45deg);opacity:0}40%{transform:scale(1) rotate(0);opacity:1}70%{transform:scale(.9)}100%{transform:scale(1.15);opacity:0}}
/* mochi */
.lqm-sticker{position:absolute;left:50%;top:-34px;padding:10px 18px;border-radius:999px;background:#ffd75e;border:3px solid #fff;box-shadow:0 5px 0 #e0a72d,0 10px 24px rgba(122,96,52,.35);font:800 22px/1 "Baloo 2",system-ui;color:#4a3418;white-space:nowrap;animation:lqm-boing 1.15s cubic-bezier(.3,1.7,.5,1) forwards}
@keyframes lqm-boing{0%{opacity:0;transform:translate(-50%,-50%) scale(.2) rotate(-12deg)}25%{opacity:1;transform:translate(-50%,-50%) scale(1.25,.85) rotate(4deg)}40%{transform:translate(-50%,-50%) scale(.92,1.1) rotate(-2deg)}55%{transform:translate(-50%,-50%) scale(1.04,.97)}82%{opacity:1;transform:translate(-50%,-60%) scale(1)}100%{opacity:0;transform:translate(-50%,-80%) scale(.9)}}
.lqm-heart{position:absolute;left:0;top:0;font-size:22px;animation:lqm-float 1.2s ease-out forwards}
@keyframes lqm-float{from{opacity:1;transform:translate(0,0) scale(.4)}to{opacity:0;transform:translate(var(--dx),-120px) scale(1.2) rotate(var(--rot))}}
.lqm-puff{position:absolute;left:50%;top:50%;width:26px;height:26px;margin:-13px;border-radius:50%;background:#fff;box-shadow:0 3px 0 #ecdcb8;animation:lqm-puff .7s cubic-bezier(.2,1.5,.4,1) forwards}
@keyframes lqm-puff{from{transform:translate(0,0) scale(.3);opacity:1}to{transform:translate(var(--dx),var(--dy)) scale(1.1);opacity:0}}
/* cloudmint and shared */
.lqm-petal{position:absolute;left:0;top:0;width:12px;height:8px;border-radius:50% 0 50% 0;background:#ffc3d9;animation:lqm-float 1.3s ease-out forwards}
.lqm-rainbow{position:absolute;left:50%;top:50%;width:140px;height:70px;margin-left:-70px;margin-top:-70px;border-radius:140px 140px 0 0;border:6px solid transparent;border-bottom:0;background:conic-gradient(from 270deg at 50% 100%,#ff8fab,#ffd66b,#7fe0c6,#9fd7ff,transparent 50%) border-box;-webkit-mask:radial-gradient(circle at 50% 100%,transparent 52px,#000 53px);mask:radial-gradient(circle at 50% 100%,transparent 52px,#000 53px);animation:lqm-pop .9s cubic-bezier(.3,1.5,.5,1) both,lqm-fade 1.4s .2s ease-in forwards}
.lqm-rays{position:absolute;left:50%;top:50%;width:220px;height:220px;margin:-110px;border-radius:50%;background:repeating-conic-gradient(from 0deg,rgba(255,214,107,.55) 0 8deg,transparent 8deg 22deg);-webkit-mask:radial-gradient(circle,#000 20%,transparent 70%);mask:radial-gradient(circle,#000 20%,transparent 70%);animation:lqm-rays 1.6s ease-out forwards}
@keyframes lqm-rays{from{transform:scale(.3) rotate(0);opacity:0}25%{opacity:1}to{transform:scale(1.3) rotate(60deg);opacity:0}}
@keyframes lqm-pop{from{transform:scale(0)}to{transform:scale(1)}}
@keyframes lqm-fade{0%,60%{opacity:1}100%{opacity:0}}
`;

function ensureStyle(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

function el(tag: string, className: string, style?: Record<string, string>): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  if (style) for (const [k, v] of Object.entries(style)) node.style.setProperty(k, v);
  return node;
}

/** Builds and plays one moment at `origin`; removes itself. Returns the host for tests. */
export function playMoment(pick: MomentPick, origin: JuiceOrigin): HTMLElement | null {
  if (typeof document === 'undefined' || document.body === null) return null;
  ensureStyle();
  const host = el('div', `lqm lqm-${pick.moment}${pick.rare ? ' is-rare' : ''}`);
  host.setAttribute('aria-hidden', 'true');
  host.style.left = `${origin.x}px`;
  host.style.top = `${origin.y}px`;
  const add = (node: HTMLElement) => host.appendChild(node);
  const scatter = (n: number, make: (i: number) => HTMLElement) => { for (let i = 0; i < n; i += 1) add(make(i)); };
  switch (pick.moment) {
    case 'comet': add(el('i', 'lqm-comet')); add(el('i', 'lqm-ring')); break;
    case 'supernova': case 'golden-nova': add(el('i', 'lqm-ring')); add(el('i', 'lqm-ring is-2')); if (pick.rare) add(el('i', 'lqm-rays')); break;
    case 'constellation': {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'lqm-const'); svg.setAttribute('viewBox', '0 0 160 120');
      const pts = [[10, 90], [46, 52], [80, 70], [112, 24], [150, 46]];
      pts.slice(1).forEach((p, i) => { const l = document.createElementNS(svg.namespaceURI, 'line'); l.setAttribute('x1', String(pts[i][0])); l.setAttribute('y1', String(pts[i][1])); l.setAttribute('x2', String(p[0])); l.setAttribute('y2', String(p[1])); l.setAttribute('style', `animation-delay:${i * 0.12}s`); svg.appendChild(l); });
      pts.forEach((p, i) => { const c = document.createElementNS(svg.namespaceURI, 'circle'); c.setAttribute('cx', String(p[0])); c.setAttribute('cy', String(p[1])); c.setAttribute('r', i === 3 ? '4' : '2.6'); c.setAttribute('style', `animation-delay:${i * 0.12}s`); svg.appendChild(c); });
      host.appendChild(svg); break;
    }
    case 'stamp': case 'golden-stamp': { const s = el('b', 'lqm-stamp'); s.textContent = pick.word || 'CLEARED'; add(s); if (pick.rare) add(el('i', 'lqm-rays')); break; }
    case 'scan': { add(el('i', 'lqm-scanline')); const l = el('i', 'lqm-lock'); l.append(el('i', ''), el('i', ''), el('i', ''), el('i', '')); add(l); break; }
    case 'lockon': { const l = el('i', 'lqm-lock'); l.append(el('i', ''), el('i', ''), el('i', ''), el('i', '')); add(l); break; }
    case 'boing': case 'golden-boing': { const s = el('b', 'lqm-sticker'); s.textContent = pick.word || 'Yay!'; add(s); if (pick.rare) add(el('i', 'lqm-rays')); scatter(6, i => { const h = el('i', 'lqm-heart', { '--dx': `${(i - 2.5) * 28}px`, '--rot': `${(i - 2.5) * 14}deg` }); h.textContent = i % 2 ? '✨' : '❤'; h.style.animationDelay = `${0.15 + i * 0.05}s`; return h; }); break; }
    case 'hearts': scatter(9, i => { const h = el('i', 'lqm-heart', { '--dx': `${(i - 4) * 22}px`, '--rot': `${(i - 4) * 10}deg` }); h.textContent = '❤'; h.style.animationDelay = `${i * 0.05}s`; h.style.color = i % 3 === 0 ? '#ffd75e' : '#ff8fab'; return h; }); break;
    case 'pop': scatter(8, i => { const a = (i / 8) * Math.PI * 2; return el('i', 'lqm-puff', { '--dx': `${Math.cos(a) * 70}px`, '--dy': `${Math.sin(a) * 70}px` }); }); break;
    case 'petals': case 'sprout': scatter(10, i => { const p = el('i', 'lqm-petal', { '--dx': `${(i - 4.5) * 20}px`, '--rot': `${i * 40}deg` }); p.style.animationDelay = `${i * 0.04}s`; return p; }); break;
    case 'bubbles': scatter(8, i => { const a = (i / 8) * Math.PI * 2; return el('i', 'lqm-puff', { '--dx': `${Math.cos(a) * 60}px`, '--dy': `${Math.sin(a) * 60 - 30}px` }); }); break;
    case 'rainbow': add(el('i', 'lqm-rainbow')); break;
    case 'golden-bloom': default: add(el('i', 'lqm-rays')); add(el('i', 'lqm-ring')); break;
  }
  if (pick.word && !['stamp', 'golden-stamp', 'boing', 'golden-boing'].includes(pick.moment)) {
    const w = el('b', 'lqm-word'); w.textContent = pick.word; add(w);
  }
  document.body.appendChild(host);
  window.setTimeout(() => host.remove(), 1800);
  return host;
}

/* ---------------------------------------------------------------------------
   Themed sounds. Each returns true when it handled the tier.
   --------------------------------------------------------------------------- */
type Voice = (ctx: AudioContext, out: AudioNode, t: number, pitch: number, rare: boolean) => void;
const SILENCE = 0.0001;

function osc(ctx: AudioContext, out: AudioNode, type: OscillatorType, f: number, v: number, t: number, a: number, d: number, bendTo?: number) {
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (bendTo) o.frequency.exponentialRampToValueAtTime(bendTo, t + d);
  g.gain.setValueAtTime(SILENCE, t); g.gain.exponentialRampToValueAtTime(Math.max(SILENCE, v), t + a); g.gain.exponentialRampToValueAtTime(SILENCE, t + d);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.02);
}
function noise(ctx: AudioContext, out: AudioNode, t: number, d: number, v: number, freq: number, q = 1) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * d)); const buf = ctx.createBuffer(1, len, ctx.sampleRate); const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = v; src.connect(f); f.connect(g); g.connect(out); src.start(t); src.stop(t + d);
}

const VOICES: Record<string, Partial<Record<JuiceTier, Voice[]>>> = {
  'starlight-voyage': {
    tick: [(c, o, t) => osc(c, o, 'sine', 1568, 0.06, t, 0.003, 0.18)],
    strike: [
      (c, o, t, p) => [1046.5, 1318.5, 1568].forEach((f, i) => osc(c, o, 'sine', f * p, 0.07, t + i * 0.055, 0.004, 0.5)),
      (c, o, t, p) => { osc(c, o, 'triangle', 784 * p, 0.08, t, 0.003, 0.4); osc(c, o, 'sine', 2349 * p, 0.03, t + 0.03, 0.01, 0.7); },
      (c, o, t, p) => [1318.5, 1760, 2093].forEach((f, i) => osc(c, o, 'sine', f * p, 0.05, t + i * 0.04, 0.004, 0.6)),
    ],
    break: [(c, o, t) => { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => osc(c, o, 'sine', f, 0.07, t + i * 0.06, 0.005, 0.9)); osc(c, o, 'sine', 130.8, 0.1, t, 0.02, 1.2); }],
    drop: [(c, o, t) => { [392, 523.25, 659.25, 783.99, 1046.5, 1568].forEach((f, i) => osc(c, o, 'sine', f, 0.07, t + i * 0.07, 0.005, 1.3)); osc(c, o, 'sine', 98, 0.12, t, 0.03, 1.6); }],
  },
  'field-protocol': {
    tick: [(c, o, t) => { noise(c, o, t, 0.03, 0.25, 3200, 6); osc(c, o, 'square', 1200, 0.03, t, 0.001, 0.03); }],
    strike: [
      (c, o, t, p) => { noise(c, o, t, 0.04, 0.35, 2600, 5); osc(c, o, 'square', 880 * p, 0.05, t + 0.02, 0.001, 0.06); osc(c, o, 'square', 1320 * p, 0.05, t + 0.09, 0.001, 0.08); },
      (c, o, t, p) => { noise(c, o, t, 0.06, 0.3, 900, 2); osc(c, o, 'sawtooth', 220 * p, 0.05, t, 0.005, 0.18, 440 * p); },
      (c, o, t, p) => { [0, 0.06, 0.12].forEach(d => osc(c, o, 'square', 1046 * p, 0.04, t + d, 0.001, 0.04)); },
    ],
    break: [(c, o, t) => { noise(c, o, t, 0.12, 0.4, 600, 1.5); osc(c, o, 'sawtooth', 110, 0.08, t, 0.01, 0.5, 55); osc(c, o, 'square', 1318, 0.05, t + 0.18, 0.001, 0.12); osc(c, o, 'square', 1760, 0.05, t + 0.3, 0.001, 0.16); }],
    drop: [(c, o, t) => { noise(c, o, t, 0.2, 0.45, 400, 1); osc(c, o, 'sawtooth', 82, 0.1, t, 0.01, 0.9, 41); [1046, 1318, 1568, 2093].forEach((f, i) => osc(c, o, 'square', f, 0.04, t + 0.25 + i * 0.08, 0.001, 0.1)); }],
  },
  'mochi-pop': {
    tick: [(c, o, t) => osc(c, o, 'sine', 900, 0.08, t, 0.003, 0.09, 1400)],
    strike: [
      (c, o, t, p) => { osc(c, o, 'sine', 660 * p, 0.12, t, 0.004, 0.22, 330 * p); osc(c, o, 'sine', 1320 * p, 0.04, t + 0.12, 0.004, 0.2); },
      (c, o, t, p) => { osc(c, o, 'sine', 300 * p, 0.12, t, 0.004, 0.12, 900 * p); osc(c, o, 'triangle', 1200 * p, 0.05, t + 0.1, 0.004, 0.25); },
      (c, o, t, p) => [784, 988, 1175].forEach((f, i) => osc(c, o, 'triangle', f * p, 0.07, t + i * 0.07, 0.004, 0.22)),
    ],
    break: [(c, o, t) => { osc(c, o, 'sine', 520, 0.13, t, 0.004, 0.35, 260); [784, 988, 1175, 1568].forEach((f, i) => osc(c, o, 'triangle', f, 0.07, t + 0.18 + i * 0.08, 0.004, 0.3)); }],
    drop: [(c, o, t) => { [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => osc(c, o, 'triangle', f, 0.08, t + i * 0.08, 0.004, 0.35)); osc(c, o, 'sine', 400, 0.1, t + 0.55, 0.004, 0.5, 1200); }],
  },
};

let variantCursor = 0;

/** Plays the themed voice for `skin`; returns false when the skin has no themed voice for this tier. */
export function playThemedVoice(ctx: AudioContext, out: AudioNode, startsAt: number, skin: string, tier: JuiceTier, pitchRatio: number, rare: boolean): boolean {
  const voices = VOICES[skin]?.[tier];
  if (!voices || voices.length === 0) return false;
  variantCursor = (variantCursor + 1 + Math.floor(Math.random() * (voices.length - 1 || 1))) % voices.length;
  voices[voices.length === 1 ? 0 : variantCursor](ctx, out, startsAt, pitchRatio, rare);
  if (rare && tier !== 'drop') [1568, 2093, 2637].forEach((f, i) => osc(ctx, out, 'sine', f, 0.035, startsAt + 0.25 + i * 0.06, 0.004, 0.5));
  return true;
}
