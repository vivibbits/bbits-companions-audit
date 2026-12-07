import {
  PITCH_MAX_SEMITONES,
  PITCH_STEP_SEMITONES,
  TIER_PROFILES,
  type JuiceTier,
} from './types';
import { currentSkin, playThemedVoice } from './theme';

const MUTE_STORAGE_KEY = 'lifequest-juice-muted';
const SILENCE = 0.0001;

type AudioContextConstructor = new () => AudioContext;

let audioContext: AudioContext | null = null;
let masterGain: GainNode | null = null;
let muted: boolean | null = null;
let rampSemitones = 0;

function readMuted(): boolean {
  if (muted !== null) {
    return muted;
  }
  if (typeof window === 'undefined') {
    return true;
  }

  try {
    muted = window.localStorage.getItem(MUTE_STORAGE_KEY) !== 'false';
  } catch {
    muted = true;
  }
  return muted;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  if (audioContext?.state === 'closed') {
    audioContext = null;
    masterGain = null;
  }
  if (audioContext !== null) {
    return audioContext;
  }

  const AudioContextImpl =
    window.AudioContext ??
    (window as typeof window & {
      webkitAudioContext?: AudioContextConstructor;
    }).webkitAudioContext;

  if (AudioContextImpl === undefined) {
    return null;
  }

  try {
    audioContext = new AudioContextImpl();
    masterGain = audioContext.createGain();
    masterGain.gain.value = 0.72;
    masterGain.connect(audioContext.destination);
    return audioContext;
  } catch {
    audioContext = null;
    masterGain = null;
    return null;
  }
}

function resume(context: AudioContext): void {
  if (context.state === 'suspended') {
    void context.resume().catch(() => {
      // A browser can reject resume outside a trusted gesture. The next hit retries.
    });
  }
}

function output(context: AudioContext): AudioNode {
  if (masterGain === null) {
    masterGain = context.createGain();
    masterGain.gain.value = 0.72;
    masterGain.connect(context.destination);
  }
  return masterGain;
}

function tone(
  context: AudioContext,
  destination: AudioNode,
  type: OscillatorType,
  frequency: number,
  volume: number,
  startsAt: number,
  attackSeconds: number,
  durationSeconds: number,
  detuneCents = 0,
): void {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  const endsAt = startsAt + durationSeconds;

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, startsAt);
  oscillator.detune.setValueAtTime(detuneCents, startsAt);

  envelope.gain.setValueAtTime(SILENCE, startsAt);
  envelope.gain.exponentialRampToValueAtTime(
    Math.max(SILENCE, volume),
    startsAt + attackSeconds,
  );
  envelope.gain.exponentialRampToValueAtTime(SILENCE, endsAt);

  oscillator.connect(envelope);
  envelope.connect(destination);
  oscillator.start(startsAt);
  oscillator.stop(endsAt + 0.01);
}

function transient(
  context: AudioContext,
  destination: AudioNode,
  startsAt: number,
  frequency: number,
  volume: number,
): void {
  tone(
    context,
    destination,
    'square',
    frequency,
    volume,
    startsAt,
    0.0015,
    0.015,
  );
}

function body(
  context: AudioContext,
  destination: AudioNode,
  startsAt: number,
  frequency: number,
  volume: number,
  durationSeconds = 0.24,
): void {
  tone(
    context,
    destination,
    'triangle',
    frequency,
    volume,
    startsAt,
    0.004,
    durationSeconds,
  );
}

function shimmer(
  context: AudioContext,
  destination: AudioNode,
  startsAt: number,
  frequency: number,
  volume: number,
): void {
  tone(
    context,
    destination,
    'sine',
    frequency,
    volume,
    startsAt,
    0.012,
    0.34,
    -7,
  );
  tone(
    context,
    destination,
    'sine',
    frequency,
    volume,
    startsAt,
    0.012,
    0.38,
    7,
  );
}

function restChord(
  context: AudioContext,
  destination: AudioNode,
  startsAt: number,
): void {
  // A low, warm major voicing: resolution and exhale, never an error cue.
  tone(context, destination, 'sine', 110, 0.12, startsAt, 0.08, 1.15);
  tone(context, destination, 'triangle', 138.59, 0.065, startsAt, 0.1, 1.05);
  tone(context, destination, 'sine', 164.81, 0.055, startsAt, 0.12, 0.95);
}

export function nextPitchSemitones(tier: JuiceTier): number {
  if (!TIER_PROFILES[tier].ramps) {
    return 0;
  }

  const current = rampSemitones;
  rampSemitones = Math.min(
    PITCH_MAX_SEMITONES,
    rampSemitones + PITCH_STEP_SEMITONES,
  );
  return current;
}

export function resetRamp(): void {
  rampSemitones = 0;
}

export function setMuted(value: boolean): void {
  if (typeof window === 'undefined') {
    return;
  }

  muted = value;

  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, String(value));
  } catch {
    // Privacy modes can block storage. The in-memory preference still works.
  }

  if (!value) {
    const context = getAudioContext();
    if (context !== null) {
      resume(context);
    }
  }
}

export function isMuted(): boolean {
  return readMuted();
}

export function playTier(tier: JuiceTier, rare = false): void {
  if (typeof window === 'undefined' || readMuted()) {
    return;
  }

  const context = getAudioContext();
  if (context === null) {
    return;
  }

  resume(context);

  const destination = output(context);
  const startsAt = context.currentTime + 0.004;
  const semitones = nextPitchSemitones(tier);
  const pitchRatio = Math.pow(2, semitones / 12);

  if (playThemedVoice(context, destination, startsAt, currentSkin(), tier, pitchRatio, rare)) {
    return;
  }

  switch (tier) {
    case 'rest':
      restChord(context, destination, startsAt);
      break;
    case 'tick':
      transient(context, destination, startsAt, 920, 0.12);
      break;
    case 'strike':
      transient(context, destination, startsAt, 720 * pitchRatio, 0.16);
      body(
        context,
        destination,
        startsAt,
        520 * pitchRatio,
        0.13,
      );
      shimmer(
        context,
        destination,
        startsAt + 0.025,
        1040 * pitchRatio,
        0.025,
      );
      break;
    case 'break':
      transient(context, destination, startsAt, 260, 0.2);
      body(context, destination, startsAt, 392, 0.16, 0.34);
      tone(context, destination, 'sine', 65.41, 0.2, startsAt, 0.004, 0.42);
      shimmer(context, destination, startsAt + 0.035, 784, 0.035);
      break;
    case 'drop':
      transient(context, destination, startsAt, 105, 0.22);
      tone(context, destination, 'sine', 55, 0.24, startsAt, 0.003, 0.58);
      body(context, destination, startsAt + 0.015, 220, 0.17, 0.5);
      shimmer(context, destination, startsAt + 0.06, 659.25, 0.045);
      break;
  }
}
