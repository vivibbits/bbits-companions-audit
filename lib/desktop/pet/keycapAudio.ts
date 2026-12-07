/** Recorded mechanical switches with an immediate local synth fallback for the Giant Fidget Keycap. */

export type KeycapSoundProfileId =
  | 'creamy-thock'
  | 'magnetic-jade'
  | 'cherry-blue'
  | 'cherry-brown'
  | 'cherry-black'
  | 'cherry-red'
  | 'topre-thock';

export interface KeycapSoundProfile {
  id: KeycapSoundProfileId;
  label: string;
  tag: string;
}

export const DEFAULT_KEYCAP_SOUND_PROFILE: KeycapSoundProfileId = 'creamy-thock';

declare const __BBITS_PUBLIC_KEYCAP_RECORDINGS__: string | undefined;
const publicRecordings: readonly string[] | undefined = typeof __BBITS_PUBLIC_KEYCAP_RECORDINGS__ === 'undefined' ? undefined : JSON.parse(__BBITS_PUBLIC_KEYCAP_RECORDINGS__);

const allSoundProfiles: readonly KeycapSoundProfile[] = Object.freeze([
  { id: 'creamy-thock', label: 'Creamy Thock', tag: 'Rainy 75' },
  { id: 'magnetic-jade', label: 'Magnetic-style', tag: 'Synthesized' },
  { id: 'cherry-blue', label: 'Clicky Blue', tag: 'MX Blue' },
  { id: 'cherry-brown', label: 'Tactile Brown', tag: 'MX Brown' },
  { id: 'cherry-black', label: 'Deep Linear', tag: 'MX Black' },
  { id: 'cherry-red', label: 'Light Linear', tag: 'MX Red' },
  { id: 'topre-thock', label: 'Topre Thock', tag: 'Deep' },
]);

export const KEYCAP_SOUND_PROFILES = publicRecordings === undefined ? allSoundProfiles : allSoundProfiles.filter(p => publicRecordings.includes(p.id));

function availableSound(profile: KeycapSoundProfileId): KeycapSoundProfileId | undefined {
  if (publicRecordings === undefined || publicRecordings.includes(profile)) return profile;
  return KEYCAP_SOUND_PROFILES[0]?.id;
}

export interface KeycapColorPreset {
  name: string;
  hex: string;
}

export const DEFAULT_KEYCAP_CAP_COLOR = '#e84f7a';
export const DEFAULT_KEYCAP_SWITCH_COLOR = '#61e5f7';

export const KEYCAP_CAP_COLOR_PRESETS: readonly KeycapColorPreset[] = Object.freeze([
  { name: 'Sakura', hex: '#e84f7a' },
  { name: 'Milk', hex: '#f4efe8' },
  { name: 'Matcha', hex: '#8ec99a' },
  { name: 'Sky', hex: '#7cc7f2' },
  { name: 'Lavender', hex: '#b598f2' },
  { name: 'Butter', hex: '#f7d66b' },
  { name: 'Peach', hex: '#f27d52' },
  { name: 'Charcoal', hex: '#343844' },
]);

export const KEYCAP_SWITCH_COLOR_PRESETS: readonly KeycapColorPreset[] = Object.freeze([
  { name: 'Aqua', hex: '#61e5f7' },
  { name: 'Jade HE', hex: '#39d98a' },
  { name: 'MX Blue', hex: '#2b9df4' },
  { name: 'MX Red', hex: '#ef4444' },
  { name: 'Panda', hex: '#f5a663' },
  { name: 'MX Brown', hex: '#9c6644' },
  { name: 'Purple', hex: '#a855f7' },
  { name: 'Lemon', hex: '#fde047' },
]);

export function isValidKeycapSoundProfile(v: unknown): v is KeycapSoundProfileId {
  return typeof v === 'string' && KEYCAP_SOUND_PROFILES.some((p) => p.id === v);
}

export function sanitizeHexColor(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  return undefined;
}

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

const recordings = new Map<string, AudioBuffer>();
const requested = new Set<string>();
let keycapVariant = 0;
type Stroke = 'down' | 'up';

function clipPath(profile: KeycapSoundProfileId, stroke: Stroke, variant: number): string {
  return '/pets/workshop/sfx/recorded-keycap/' + profile + '/' + stroke + '-' + variant + '.wav';
}

function queueKeycapClip(ctx: AudioContext, url: string): void {
  if (requested.has(url)) return;
  requested.add(url);
  void fetch(url).then(response => {
    if (!response.ok) throw new Error('Missing keycap recording');
    return response.arrayBuffer();
  }).then(bytes => ctx.decodeAudioData(bytes)).then(buffer => {
    recordings.set(url, buffer);
  }).catch(() => { /* Built-in synth remains available offline or without the optional toy assets. */ });
}

export function preloadKeycapProfile(profile: KeycapSoundProfileId = DEFAULT_KEYCAP_SOUND_PROFILE): void {
  const available = availableSound(profile);
  if (!available || available === 'magnetic-jade') return;
  const ctx = getAudioContext();
  if (!ctx) return;
  for (const stroke of ['down', 'up'] as const) {
    for (let variant = 1; variant <= 3; variant++) queueKeycapClip(ctx, clipPath(available, stroke, variant));
  }
}

function playFallbackSwitchTransient(ctx: AudioContext, profile: KeycapSoundProfileId, phase: 'down' | 'up', gainLevel: number): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const baseFreq =
    profile === 'cherry-blue' ? 1950 :
    profile === 'magnetic-jade' ? 1450 :
    profile === 'topre-thock' ? 320 :
    profile === 'cherry-black' ? 420 :
    profile === 'cherry-brown' ? 830 : 620;
  osc.type = profile === 'cherry-blue' || profile === 'magnetic-jade' ? 'triangle' : 'sine';
  osc.frequency.setValueAtTime(phase === 'down' ? baseFreq : baseFreq * 1.25, now);
  osc.frequency.exponentialRampToValueAtTime(110, now + 0.032);
  gain.gain.setValueAtTime(Math.max(0.001, gainLevel * (phase === 'down' ? 0.35 : 0.22)), now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.042);
}

/** Play the selected recording locally, falling back to synthesis while it loads. */
export function playKeycapSound(
  profile: KeycapSoundProfileId = DEFAULT_KEYCAP_SOUND_PROFILE,
  phase: 'down' | 'up' = 'down',
  volume = 0.75,
): void {
  const available = availableSound(profile);
  if (!available || volume <= 0.001) return;
  if (available !== profile) return playKeycapSound(available, phase, volume);
  const ctx = getAudioContext();
  if (!ctx) return;

  const level = Math.min(1, Math.max(0.05, volume));
  if (profile !== 'magnetic-jade') {
    const variant = (keycapVariant++ % 3) + 1;
    const buffer = recordings.get(clipPath(profile, phase, variant)) ?? recordings.get(clipPath(profile, phase, 1));
    if (buffer) {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.playbackRate.value = 1 + (variant - 2) * 0.015;
      gain.gain.value = level;
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start();
      return;
    }
    preloadKeycapProfile(profile);
  }
  playFallbackSwitchTransient(ctx, profile, phase, level);
}
