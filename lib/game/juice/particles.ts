import { isFrozen } from './hitstop';
import type { ParticleShape } from './theme';
import {
  PARTICLE_CANVAS_ID,
  type JuiceOrigin,
  type JuiceTier,
} from './types';

interface Particle {
  alive: boolean;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  gravity: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  shape: ParticleShape;
  spin: number;
  angle: number;
}

interface ParticleStyle {
  colors: readonly string[];
  gravity: number;
  life: number;
  size: number;
  speed: number;
}

const MAX_PARTICLES = 256;
const MAX_DELTA_SECONDS = 1 / 30;
const PARTICLE_STYLES: Record<JuiceTier, ParticleStyle> = {
  rest: {
    colors: ['#f1b76a'],
    gravity: 80,
    life: 0.5,
    size: 2,
    speed: 30,
  },
  tick: {
    colors: ['#ffffff'],
    gravity: 160,
    life: 0.22,
    size: 2,
    speed: 80,
  },
  strike: {
    colors: ['#64e8ff', '#ffd66b', '#ffffff'],
    gravity: 520,
    life: 0.38,
    size: 3,
    speed: 250,
  },
  break: {
    colors: ['#64e8ff', '#ff8f70', '#ffd66b', '#ffffff'],
    gravity: 460,
    life: 0.55,
    size: 4,
    speed: 340,
  },
  drop: {
    colors: ['#ffd66b', '#fff0a8', '#ff8f70', '#ffffff'],
    gravity: 600,
    life: 0.72,
    size: 5,
    speed: 390,
  },
};

const pool: Particle[] = [];

let canvas: HTMLCanvasElement | null = null;
let context: CanvasRenderingContext2D | null = null;
let viewportWidth = 0;
let viewportHeight = 0;
let frameId: number | null = null;
let lastFrameTime = 0;
let resizeListening = false;

function resizeCanvas(): void {
  if (
    typeof window === 'undefined' ||
    canvas === null ||
    context === null
  ) {
    return;
  }

  const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
  viewportWidth = window.innerWidth;
  viewportHeight = window.innerHeight;
  canvas.width = Math.round(viewportWidth * pixelRatio);
  canvas.height = Math.round(viewportHeight * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
}

function ensureCanvas(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return null;
  }

  if (canvas !== null && context !== null && canvas.isConnected) {
    return context;
  }

  const existing = document.getElementById(PARTICLE_CANVAS_ID);
  if (existing instanceof HTMLCanvasElement) {
    canvas = existing;
  } else {
    if (document.body === null) {
      return null;
    }
    canvas = document.createElement('canvas');
    canvas.id = PARTICLE_CANVAS_ID;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText =
      'position:fixed;inset:0;pointer-events:none;z-index:2147483646;';
    document.body.appendChild(canvas);
  }

  context = canvas.getContext('2d');
  if (context === null) {
    canvas = null;
    return null;
  }

  resizeCanvas();
  if (!resizeListening) {
    window.addEventListener('resize', resizeCanvas, { passive: true });
    resizeListening = true;
  }
  return context;
}

function acquireParticle(): Particle | null {
  for (let index = 0; index < pool.length; index += 1) {
    if (!pool[index].alive) {
      return pool[index];
    }
  }

  if (pool.length >= MAX_PARTICLES) {
    return null;
  }

  const particle: Particle = {
    alive: false,
    x: 0,
    y: 0,
    velocityX: 0,
    velocityY: 0,
    gravity: 0,
    life: 0,
    maxLife: 0,
    size: 0,
    color: '#ffffff',
    shape: 'square',
    spin: 0,
    angle: 0,
  };
  pool.push(particle);
  return particle;
}

function animate(timestamp: number): void {
  if (context === null) {
    frameId = null;
    return;
  }

  if (isFrozen()) {
    lastFrameTime = timestamp;
    frameId = window.requestAnimationFrame(animate);
    return;
  }

  const elapsed =
    lastFrameTime === 0
      ? 0
      : Math.min(MAX_DELTA_SECONDS, (timestamp - lastFrameTime) / 1000);
  lastFrameTime = timestamp;

  context.clearRect(0, 0, viewportWidth, viewportHeight);
  let aliveCount = 0;

  for (let index = 0; index < pool.length; index += 1) {
    const particle = pool[index];
    if (!particle.alive) {
      continue;
    }

    particle.life -= elapsed;
    if (particle.life <= 0) {
      particle.alive = false;
      continue;
    }

    particle.velocityY += particle.gravity * elapsed;
    particle.x += particle.velocityX * elapsed;
    particle.y += particle.velocityY * elapsed;

    const progress = particle.life / particle.maxLife;
    context.globalAlpha = progress * progress;
    context.fillStyle = particle.color;
    particle.angle += particle.spin * elapsed;
    drawShape(context, particle);
    aliveCount += 1;
  }

  context.globalAlpha = 1;
  if (aliveCount > 0) {
    frameId = window.requestAnimationFrame(animate);
  } else {
    frameId = null;
    lastFrameTime = 0;
    context.clearRect(0, 0, viewportWidth, viewportHeight);
  }
}

function drawShape(ctx: CanvasRenderingContext2D, p: Particle): void {
  const s = p.size;
  if (p.shape === 'square') { ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s); return; }
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);
  ctx.beginPath();
  switch (p.shape) {
    case 'circle': ctx.arc(0, 0, s / 2, 0, Math.PI * 2); ctx.fill(); break;
    case 'ring': ctx.lineWidth = Math.max(1, s / 4); ctx.strokeStyle = p.color; ctx.arc(0, 0, s / 2, 0, Math.PI * 2); ctx.stroke(); break;
    case 'diamond': ctx.moveTo(0, -s * 0.7); ctx.lineTo(s * 0.45, 0); ctx.lineTo(0, s * 0.7); ctx.lineTo(-s * 0.45, 0); ctx.closePath(); ctx.fill(); break;
    case 'shard': ctx.moveTo(-s * 0.2, -s); ctx.lineTo(s * 0.35, -s * 0.1); ctx.lineTo(-s * 0.05, s); ctx.closePath(); ctx.fill(); break;
    case 'star': for (let i = 0; i < 8; i += 1) { const r = i % 2 === 0 ? s * 0.8 : s * 0.22; const a = (i * Math.PI) / 4; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); break;
    case 'heart': { const h = s * 0.6; ctx.moveTo(0, h * 0.9); ctx.bezierCurveTo(-h * 1.6, -h * 0.2, -h * 0.6, -h * 1.4, 0, -h * 0.4); ctx.bezierCurveTo(h * 0.6, -h * 1.4, h * 1.6, -h * 0.2, 0, h * 0.9); ctx.fill(); break; }
    default: ctx.fillRect(-s / 2, -s / 2, s, s);
  }
  ctx.restore();
}

export function burst(
  origin: JuiceOrigin,
  count: number,
  tier: JuiceTier,
  customColors?: readonly string[],
  shapes?: readonly ParticleShape[],
): void {
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    !Number.isFinite(count) ||
    count <= 0 ||
    ensureCanvas() === null
  ) {
    return;
  }

  const style = PARTICLE_STYLES[tier];
  const particleCount = Math.min(MAX_PARTICLES, Math.floor(count));
  const palette = customColors && customColors.length > 0 ? customColors : style.colors;

  for (let index = 0; index < particleCount; index += 1) {
    const particle = acquireParticle();
    if (particle === null) {
      break;
    }

    const angle = Math.random() * Math.PI * 2;
    const speed = style.speed * (0.45 + Math.random() * 0.55);
    const life = style.life * (0.72 + Math.random() * 0.28);

    particle.alive = true;
    particle.x = origin.x;
    particle.y = origin.y;
    particle.velocityX = Math.cos(angle) * speed;
    particle.velocityY = Math.sin(angle) * speed - speed * 0.28;
    particle.gravity = style.gravity;
    particle.life = life;
    particle.maxLife = life;
    particle.size = style.size * (0.75 + Math.random() * 0.75);
    particle.color =
      palette[Math.floor(Math.random() * palette.length)];
    particle.shape = shapes && shapes.length > 0 ? shapes[Math.floor(Math.random() * shapes.length)] : 'square';
    particle.angle = Math.random() * Math.PI * 2;
    particle.spin = (Math.random() - 0.5) * 10;
    if (particle.shape !== 'square') particle.size *= 2.2;
  }

  if (frameId === null) {
    lastFrameTime = 0;
    frameId = window.requestAnimationFrame(animate);
  }
}
