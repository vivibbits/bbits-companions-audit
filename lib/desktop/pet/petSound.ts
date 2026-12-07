/**
 * Desk pet sound effects (job SFX1).
 *
 * Everything is synthesised with the Web Audio API (oscillators, one shared noise buffer, envelopes):
 * no audio files, nothing to download, works offline. The style is a soft, cosy toy: short (< 0.6 s),
 * quiet, rounded attacks, a low-pass on the master bus.
 *
 * Sound never feeds back into behaviour. The layer hands this module the frame the renderer is about to
 * draw (clip, prop fx, toy reaction); nothing here is read by the brain, the social director or the toy
 * physics, and the pitch/volume variation uses its own seeded PRNG (never the brain or social RNG).
 *
 * Layers:
 *  - `stepPetSoundTrack`: pure. One pet's frame in, sound cues out (clip starts + measured clip frames).
 *  - `PetSoundEngine`: rate limiter + mix (on/off, volume, quiet, focus, fullscreen) over a `PetSoundBackend`.
 *  - `createWebAudioBackend`: the real synthesiser; one lazily created AudioContext, unlocked on the first
 *    user gesture (autoplay policy). Before that, cues are dropped, never queued.
 *  - `createDeskPetSounds`: what `DeskPetLayer` calls (`observe` per pet, `endFrame` once per tick).
 */
import type { PetClipName } from './petBrain';
import { isKeycapPropId } from './petItems';
import { getAvailablePetKinds, getPetKind, type PetKind } from './petKinds';
import { DEFAULT_SOUND_VOLUME, DEFAULT_SOUNDS_ON } from './settings';

export type PetSoundId =
  | 'boing' // mushroom trampoline contact
  | 'tap' // yarn / toy swat or kick, any paw swat
  | 'swish' // feather wand flick / catch
  | 'crunch' // treat chew frames
  | 'whoosh' // jump up, hop down, pounce take-off
  | 'pad' // landings
  | 'chirp' // happy_hop
  | 'pip' // boop
  | 'squeak' // social_startle_jump
  | 'zz' // falling asleep (once)
  | 'lift' // picked up
  | 'drop' // let go
  | 'tok' // an item knocked off a surface
  | 'shutter'; // the pocket camera flash

/** Every sound, in the order the preview page lists them. Petting is deliberately silent (owner: no purr). */
export const PET_SOUND_IDS: readonly PetSoundId[] = Object.freeze([
  'boing', 'tap', 'swish', 'crunch', 'whoosh', 'pad', 'chirp', 'pip', 'squeak', 'zz', 'lift', 'drop', 'tok', 'shutter',
]);

/**
 * Recorded voice lines (decoded sample buffers), per pet kind. Slots, not files: `voice` = the happy line
 * (greeting, boop, waking, put down), `voice_question` = the curious line, `voice_hop` = a happy hop's own line.
 */
export type PetVoiceId = 'voice' | 'voice_question' | 'voice_hop';
/** Anything the tracker can ask for: a synthesised sound or a voice line. */
export type PetCueId = PetSoundId | PetVoiceId;

/**
 * Voice files per kind and slot: base paths without extension, one per variant (a slot with two variants picks one
 * at random from the engine's seeded stream). Each base exists as `.ogg` (Vorbis) and `.mp3`: Ogg is tried first,
 * mp3 when Ogg does not decode (Safari / WebKit on macOS). The owner's recordings, trimmed to mono.
 */
export const PET_VOICE_FILES: Readonly<Partial<Record<PetKind, Readonly<Partial<Record<PetVoiceId, readonly string[]>>>>>> = Object.freeze({
  // Doro intentionally has no built-in recordings. Only an installed pack supplies them.
  'creator-lifequest-jingjing': Object.freeze({
    voice: Object.freeze(['/pets/lifequest-cast/jingjing-voice/jingjing_hi']),
    voice_question: Object.freeze(['/pets/lifequest-cast/jingjing-voice/jingjing_name']),
    voice_hop: Object.freeze(['/pets/lifequest-cast/jingjing-voice/jingjing_laugh']),
  }),
  'creator-lifequest-gugugaga': Object.freeze({
    voice: Object.freeze(['/pets/lifequest-cast/gugugaga-voice/gugugaga_normal', '/pets/lifequest-cast/gugugaga-voice/gugugaga_normal2']),
    voice_question: Object.freeze(['/pets/lifequest-cast/gugugaga-voice/gugugaga_question']),
  }),
  'little-vivi': Object.freeze({
    voice_hop: Object.freeze(['/pets/little-vivi/sfx/lv_happy_hop']),
    voice: Object.freeze(['/pets/little-vivi/sfx/lv_mew_happy_1', '/pets/little-vivi/sfx/lv_mew_happy_2']),
    voice_question: Object.freeze(['/pets/little-vivi/sfx/lv_mew_curious']),
  }),
});

/** Container formats tried in order for every voice base path. */
export const VOICE_FORMATS: readonly string[] = Object.freeze(['ogg', 'mp3']);

/** The variant base paths of `kind`'s `id` line (empty when that kind has no such line). */
const importedVoiceVariants = new Map<PetKind, Partial<Record<PetVoiceId, readonly string[]>>>();

export function voiceVariants(kind: PetKind, id: PetVoiceId): readonly string[] {
  const imported = importedVoiceVariants.get(kind);
  return imported ? imported[id] ?? [] : PET_VOICE_FILES[kind]?.[id] ?? [];
}

/** Installs recordings supplied by an imported pet pack and returns a cleanup function. */
export function registerImportedPetVoices(kind: PetKind, recordings: Partial<Record<PetVoiceId, Blob>>): () => void {
  const urls: string[] = [];
  const variants: Partial<Record<PetVoiceId, readonly string[]>> = {};
  for (const id of ['voice', 'voice_question', 'voice_hop'] as const) {
    const recording = recordings[id];
    if (!recording) continue;
    const url = URL.createObjectURL(recording);
    urls.push(url);
    variants[id] = [url];
  }
  const previous = importedVoiceVariants.get(kind);
  importedVoiceVariants.set(kind, variants);
  // A pack can be installed after the first audio gesture.
  // Warm just its local Blob URLs so the first in-game cue has a decoded sample.
  const bank = voiceBank();
  if (bank) for (const url of urls) void bank.load(url);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    if (importedVoiceVariants.get(kind) === variants) {
      if (previous) importedVoiceVariants.set(kind, previous);
      else importedVoiceVariants.delete(kind);
    }
    urls.forEach(url => URL.revokeObjectURL(url));
  };
}

export const PET_SOUND_LABELS: Readonly<Record<PetSoundId, string>> = Object.freeze({
  boing: 'Mushroom boing',
  tap: 'Yarn tap',
  swish: 'Feather swish',
  crunch: 'Treat crunch',
  whoosh: 'Jump whoosh',
  pad: 'Landing pad',
  chirp: 'Happy chirp',
  pip: 'Boop pip',
  squeak: 'Startle squeak',
  zz: 'Sleepy zz',
  lift: 'Pick up',
  drop: 'Put down',
  tok: 'Item knocked',
  shutter: 'Camera click',
});

// ---------------------------------------------------------------------------------------------
// Event -> sound mapping (pure)
// ---------------------------------------------------------------------------------------------

/** Clips are authored at 24 fps; frame 1 is t = 0 (public/pets/<pet>/clips.json). */
const CLIP_FPS = 24;

/**
 * Sounds keyed to clip frames (1-based, as in clips.json). Frames were measured from the GLB animation
 * (foot / head world heights via FK), not guessed:
 *  - pounce: front feet touch down at frame 11.  - swat: paw contact at frame 6.
 *  - eat: head bottoms out (bite) at frames 3, 11, 19 of each loop.  - boop: nose fully forward at frame 5.
 *  - land_ledge: front feet touch at frame 5.  - social_startle_jump: last crouch frame 7 (leaves floor at 8).
 *  - happy_hop: push-off at frame 4.
 * jump_up / hop_down / pounce whooshes and the land pad sit at frame 2 (42 ms): prop-play arcs move her from the
 * first tick and cut the clip at 0.45-0.55 s, so jump_up's authored lift-off (frame 17, 0.67 s) is never reached.
 * Frame 2, not 1, because the brain emits a mushroom squash one tick AFTER the land / take-off clip starts
 * (measured in petSoundBrain.test.ts); the short wait lets that boing replace the pad or whoosh.
 * `once`: fire only on the first pass of a looping clip.
 */
export const CLIP_SOUND_MARKS: Readonly<Partial<Record<PetClipName, readonly { frame: number; id: PetSoundId; once?: boolean }[]>>> = Object.freeze({
  jump_up: [{ frame: 2, id: 'whoosh' }],
  hop_down: [{ frame: 2, id: 'whoosh' }],
  pounce: [{ frame: 2, id: 'whoosh' }, { frame: 11, id: 'pad' }],
  land: [{ frame: 2, id: 'pad' }],
  land_ledge: [{ frame: 5, id: 'pad' }],
  happy_hop: [{ frame: 4, id: 'chirp' }],
  boop: [{ frame: 5, id: 'pip' }],
  social_startle_jump: [{ frame: 7, id: 'squeak' }],
  swat: [{ frame: 6, id: 'tap' }],
  eat: [{ frame: 3, id: 'crunch' }, { frame: 11, id: 'crunch' }, { frame: 19, id: 'crunch' }],
  sleep: [{ frame: 1, id: 'zz', once: true }],
  held: [{ frame: 1, id: 'lift', once: true }],
});

type VoiceMark = { frame: number; id: PetVoiceId; once?: boolean; replaces?: PetSoundId };
type ClipVoiceMarks = Partial<Record<PetClipName, readonly VoiceMark[]>>;

/**
 * Voice lines on clip frames, per kind. `replaces`: the synth mark on the same clip that this kind never plays (her
 * voice is that moment's sound). Frames were measured from each GLB (head bone): wake_up's first head lift peaks
 * around 22 for both; social_nose_touch reaches the other pet at 22 for Doro and at 28 for Little Vivi (her lean is
 * slower). Being picked up asks the curious line (held, first pass); being put down says the happy line (see the
 * held -> other transition). Little Vivi keeps her synth squeak on a startle (no recording for it yet).
 */
export const VOICE_MARKS: Readonly<Partial<Record<PetKind, Readonly<ClipVoiceMarks>>>> = Object.freeze({
  doro: Object.freeze<ClipVoiceMarks>({
    happy_hop: [{ frame: 4, id: 'voice', replaces: 'chirp' }],
    boop: [{ frame: 5, id: 'voice', replaces: 'pip' }],
    social_nose_touch: [{ frame: 22, id: 'voice', once: true }],
    wake_up: [{ frame: 22, id: 'voice', once: true }],
    look_around: [{ frame: 1, id: 'voice_question', once: true }],
    peek_down: [{ frame: 1, id: 'voice_question', once: true }],
    held: [{ frame: 1, id: 'voice_question', once: true }],
    social_sniff: [{ frame: 1, id: 'voice_question', once: true }],
    social_startle_jump: [{ frame: 7, id: 'voice_question', replaces: 'squeak' }],
  }),
  'little-vivi': Object.freeze<ClipVoiceMarks>({
    happy_hop: [{ frame: 4, id: 'voice_hop', replaces: 'chirp' }],
    boop: [{ frame: 5, id: 'voice', replaces: 'pip' }],
    social_nose_touch: [{ frame: 28, id: 'voice', once: true }],
    wake_up: [{ frame: 22, id: 'voice', once: true }],
    look_around: [{ frame: 1, id: 'voice_question', once: true }],
    peek_down: [{ frame: 1, id: 'voice_question', once: true }],
    held: [{ frame: 1, id: 'voice_question', once: true }],
    social_sniff: [{ frame: 1, id: 'voice_question', once: true }],
  }),
  'creator-lifequest-jingjing': Object.freeze<ClipVoiceMarks>({
    happy_hop: [{ frame: 4, id: 'voice_hop', replaces: 'chirp' }],
    boop: [{ frame: 5, id: 'voice', replaces: 'pip' }],
    social_nose_touch: [{ frame: 22, id: 'voice', once: true }],
    held: [{ frame: 1, id: 'voice_question', once: true }],
  }),
  'creator-lifequest-gugugaga': Object.freeze<ClipVoiceMarks>({
    happy_hop: [{ frame: 4, id: 'voice', replaces: 'chirp' }],
    boop: [{ frame: 5, id: 'voice', replaces: 'pip' }],
    social_nose_touch: [{ frame: 22, id: 'voice', once: true }],
    wake_up: [{ frame: 10, id: 'voice', once: true }],
    look_around: [{ frame: 1, id: 'voice_question', once: true }],
    peek_down: [{ frame: 1, id: 'voice_question', once: true }],
    held: [{ frame: 1, id: 'voice_question', once: true }],
    social_sniff: [{ frame: 1, id: 'voice_question', once: true }],
  }),
});

type CueMark = { frame: number; id: PetCueId; once?: boolean };
const marksCache = new Map<string, readonly CueMark[]>();
/** The synth marks of `clip`, minus those a voiced kind replaces, plus that kind's voice marks. */
export function clipMarksFor(kind: PetKind, clip: PetClipName): readonly CueMark[] {
  const synth: readonly CueMark[] = CLIP_SOUND_MARKS[clip] ?? [];
  const voice = (VOICE_MARKS[kind]?.[clip] ?? []).filter(mark => voiceVariants(kind, mark.id).length > 0);
  // Pack installation/removal can change which voice marks replace a synth cue.
  const key = `${kind}/${clip}/${voice.map(mark => mark.id).join(',')}`;
  let marks = marksCache.get(key);
  if (!marks) {
    const replaced = new Set(voice.map((v) => v.replaces).filter(Boolean));
    marks = [...synth.filter((m) => !replaced.has(m.id as PetSoundId)), ...voice.map(({ frame, id, once }) => ({ frame, id, once }))];
    marksCache.set(key, marks);
  }
  return marks;
}

/** What the sound tracker reads from one rendered pet frame (a subset of `PetBrainOutput`). */
export interface PetSoundFrame {
  clip: PetClipName;
  /** Looping clips replay their frame marks every pass; one-shots hold their last frame (renderer clamps). */
  loop?: boolean;
  hidden: boolean;
  socialClipToken?: string;
  propFx?: { id?: string; kind: string; seq: number; strength?: number } | null;
  fx?: readonly { kind: string }[];
  toyReaction?: { kind: string } | null;
}

export interface PetSoundCue {
  id: PetCueId;
  /** 0..~1.8: harder contacts (mushroom drops) sound a little bigger and lower. */
  strength?: number;
  /** The put-down line: exempt from the per-pet voice gap (the pick-up line just spent it), not the all-pets gap. */
  putDown?: boolean;
}

/** Per-pet tracking state. Owned by the sound module; never shared with the brain. */
export interface PetSoundTrack {
  clip: PetClipName;
  token: string | undefined;
  /** Seconds since this clip instance started (renderer restarts on clip change or new social token). */
  t: number;
  /** Loop pass of the current clip (eat loops). */
  pass: number;
  fired: number[];
  propSeq: number | null;
  toyTapThisClip: boolean;
  /** Seconds since the last mushroom boing (survives clip restarts). */
  sinceBoing: number;
}

/** A pad or whoosh this close to a boing (either side) is the same contact: the boing alone plays. */
export const BOING_MASKS_SEC = 0.12;

function clipDurationSec(kind: PetKind, clip: PetClipName): number {
  const entry = getPetKind(kind).clipsManifest.clips.find((c) => c.name === clip) as { frame_count?: number } | undefined;
  const frames = entry?.frame_count;
  return typeof frames === 'number' && frames > 0 ? frames / CLIP_FPS : Infinity;
}

const TOY_TAP_REACTIONS = new Set(['swat_yarn', 'nudge_yarn', 'pounce_yarn']);

/**
 * Advances one pet's sound track by `dt` and returns the cues to play this tick. Petting clips have no marks: silent.
 * Pure: same inputs, same outputs. `prev` undefined (first sighting, or after being hidden) records a
 * baseline and fires nothing, so mounting or un-hiding never makes a burst.
 */
export function stepPetSoundTrack(
  prev: PetSoundTrack | undefined,
  frame: PetSoundFrame,
  dt: number,
  kind: PetKind = 'little-vivi',
): { track: PetSoundTrack | undefined; cues: PetSoundCue[] } {
  if (frame.hidden) return { track: undefined, cues: [] };
  const propSeq = frame.propFx ? frame.propFx.seq : prev?.propSeq ?? null;
  if (!prev) {
    return {
      track: { clip: frame.clip, token: frame.socialClipToken, t: 0, pass: 0, fired: [], propSeq, toyTapThisClip: false, sinceBoing: Infinity },
      cues: [],
    };
  }
  const cues: PetSoundCue[] = [];
  const restarted = frame.clip !== prev.clip || (!!frame.socialClipToken && frame.socialClipToken !== prev.token);
  const track: PetSoundTrack = restarted
    ? { clip: frame.clip, token: frame.socialClipToken, t: 0, pass: 0, fired: [], propSeq, toyTapThisClip: false, sinceBoing: prev.sinceBoing + Math.max(0, dt) }
    : { ...prev, token: frame.socialClipToken, t: prev.t + Math.max(0, dt), fired: prev.fired.slice(), propSeq, sinceBoing: prev.sinceBoing + Math.max(0, dt) };

  // Let go: leaving `held` for anything else.
  if (restarted && prev.clip === 'held' && frame.clip !== 'held') {
    cues.push({ id: 'drop' });
    if (voiceVariants(kind, 'voice').length) cues.push({ id: 'voice', putDown: true });
  }

  // Event edges from the brain's own output (single ticks / sequence numbers).
  if (frame.propFx && frame.propFx.seq !== prev.propSeq) {
    if (frame.propFx.kind === 'squash') {
      if (!isKeycapPropId(frame.propFx.id)) {
        cues.push({ id: 'boing', strength: frame.propFx.strength ?? 1 });
      }
      track.sinceBoing = 0;
    }
    else if (frame.propFx.kind === 'knock') cues.push({ id: 'tok' });
  }
  const reaction = frame.toyReaction?.kind;
  if (reaction && TOY_TAP_REACTIONS.has(reaction)) {
    // The ball moves on this very tick (toys.applyToyReaction), so the tap goes here, not on a clip frame.
    cues.push({ id: 'tap' });
    track.toyTapThisClip = true;
  } else if (reaction === 'catch_feather') {
    cues.push({ id: 'swish' });
  }
  if (frame.fx?.some((f) => f.kind === 'flash')) cues.push({ id: 'shutter' });

  // Clip-frame marks.
  const marks = clipMarksFor(kind, frame.clip);
  if (marks.length) {
    const dur = clipDurationSec(kind, frame.clip);
    if (frame.loop && Number.isFinite(dur) && track.t >= dur) {
      const passes = Math.floor(track.t / dur);
      track.t -= passes * dur;
      track.pass += passes;
      track.fired = [];
    }
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i];
      if (track.fired.includes(i) || (m.once && track.pass > 0)) continue;
      if (track.t + 1e-6 >= (m.frame - 1) / CLIP_FPS) {
        track.fired.push(i);
        // One sound per toy hit: the reaction already tapped for this swat (or boat boop).
        if ((m.id === 'tap' || m.id === 'pip' || frame.clip === 'boop') && track.toyTapThisClip) continue;
        // A boing just happened (this tick or a tick ago): it is this contact's sound.
        if ((m.id === 'pad' || m.id === 'whoosh') && track.sinceBoing < BOING_MASKS_SEC) continue;
        cues.push({ id: m.id });
      }
    }
  }

  // (A trampoline contact is one sound: pads and whooshes are only ever clip marks, masked by `sinceBoing` above.)
  return { track, cues };
}

// ---------------------------------------------------------------------------------------------
// Engine: mix + rate limiting over a backend
// ---------------------------------------------------------------------------------------------

export interface PetSoundPlayOptions {
  /** Linear gain for this voice (already includes master volume and variation). */
  gain: number;
  /** Playback pitch multiplier (1 = as designed). */
  pitch: number;
  strength: number;
}

export interface PetSoundBackend {
  /** True once an AudioContext exists and runs (after the first user gesture). */
  isReady(): boolean;
  /** Seconds on a monotonic clock. */
  now(): number;
  /** Plays a one-shot and returns its length in seconds. */
  play(id: PetSoundId, options: PetSoundPlayOptions): number;
  /**
   * Plays a decoded voice line for `kind` and returns its length in seconds, or 0 when it is not available
   * (no file for that kind, still loading, or the load failed: silence, never an error).
   */
  playVoice(kind: PetKind, id: PetVoiceId, options: { gain: number; rate: number; variant: number }): number;
  stopAll(): void;
}

export interface PetSoundMix {
  enabled: boolean;
  /** 0..1 */
  volume: number;
  quiet: boolean;
  focusRunning: boolean;
  fullscreen: boolean;
}

/** Minimum seconds between two plays of the same sound (any pet), and per pet. */
export const SOUND_GAPS: Readonly<Record<PetSoundId, { any: number; pet: number }>> = Object.freeze({
  boing: { any: 0.12, pet: 0.2 },
  tap: { any: 0.12, pet: 0.3 },
  swish: { any: 0.25, pet: 0.5 },
  crunch: { any: 0.12, pet: 0.25 },
  whoosh: { any: 0.15, pet: 0.3 },
  pad: { any: 0.12, pet: 0.3 },
  chirp: { any: 0.5, pet: 2.5 },
  pip: { any: 0.3, pet: 0.6 },
  squeak: { any: 0.6, pet: 1.5 },
  zz: { any: 5, pet: 120 },
  lift: { any: 0.2, pet: 0.4 },
  drop: { any: 0.2, pet: 0.4 },
  tok: { any: 0.3, pet: 0.5 },
  shutter: { any: 0.4, pet: 1 },
});

/** At most this many sounds at once. */
export const MAX_CONCURRENT_SOUNDS = 3;
/** Voice lines: at most one per pet every 6 s, and one across all pets every 2.5 s (the put-down line skips the first). */
export const VOICE_GAP_PET_SEC = 6;
export const VOICE_GAP_ANY_SEC = 2.5;
/** Voice loudness before the master volume (Doro's recordings peak near -4.7 dBFS, Little Vivi's are normalised to -6). */
const VOICE_LEVEL = 0.8;
/** Quiet mode keeps sounds, very softly. */
export const QUIET_VOLUME_FACTOR = 0.3;
/** Base loudness of each sound before the master volume (they are all meant to sit well below the UI). */
const SOUND_LEVEL: Readonly<Record<PetSoundId, number>> = Object.freeze({
  boing: 0.75, tap: 0.6, swish: 0.45, crunch: 0.4, whoosh: 0.4, pad: 0.55, chirp: 0.5, pip: 0.45,
  squeak: 0.5, zz: 0.22, lift: 0.4, drop: 0.4, tok: 0.55, shutter: 0.4,
});
/** Doro is a bigger, rounder pet: a touch lower. */
const KIND_PITCH: Readonly<Record<PetKind, number>> = Object.freeze({ 'little-vivi': 1, doro: 0.9 });

/** mulberry32: the engine's own variation stream, never the brain/social RNG. */
export function createVariationRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class PetSoundEngine {
  private readonly lastAny = new Map<PetSoundId, number>();
  private readonly lastPet = new Map<string, number>();
  private lastVoiceAny: number | null = null;
  private readonly lastVoicePet = new Map<string, number>();
  private voiceEnds: number[] = [];
  private mix: PetSoundMix = { enabled: DEFAULT_SOUNDS_ON, volume: DEFAULT_SOUND_VOLUME, quiet: false, focusRunning: false, fullscreen: false };
  private readonly rng: () => number;

  constructor(private readonly backend: PetSoundBackend, options: { seed?: number; random?: () => number } = {}) {
    this.rng = options.random ?? createVariationRng(options.seed ?? 0x5f1);
  }

  /** Effective master gain, 0 when muted (off, volume 0, focus session or fullscreen). */
  masterGain(): number {
    const m = this.mix;
    if (!m.enabled || m.focusRunning || m.fullscreen) return 0;
    return Math.max(0, Math.min(1, m.volume)) * (m.quiet ? QUIET_VOLUME_FACTOR : 1);
  }

  setMix(mix: PetSoundMix): void {
    this.mix = mix;
  }

  private activeVoices(now: number): number {
    this.voiceEnds = this.voiceEnds.filter((end) => end > now);
    return this.voiceEnds.length;
  }

  /**
   * Plays `id` for `petId` if allowed: unmuted, audio unlocked, past both gaps, under the voice cap.
   * Returns whether it played. `force` (preview buttons) skips the gaps and the cap, not the unlock.
   */
  trigger(petId: string, id: PetSoundId, opts: { strength?: number; kind?: PetKind; force?: boolean; gain?: number } = {}): boolean {
    const master = opts.gain ?? this.masterGain();
    if (master <= 0 || !this.backend.isReady()) return false;
    const now = this.backend.now();
    const gaps = SOUND_GAPS[id];
    const petKey = `${petId}\u0000${id}`;
    if (!opts.force) {
      const any = this.lastAny.get(id);
      if (any !== undefined && now - any < gaps.any) return false;
      const pet = this.lastPet.get(petKey);
      if (pet !== undefined && now - pet < gaps.pet) return false;
      if (this.activeVoices(now) >= MAX_CONCURRENT_SOUNDS) return false;
    }
    const strength = opts.strength ?? 1;
    const pitch = (KIND_PITCH[opts.kind ?? 'little-vivi'] ?? 1) * (0.94 + this.rng() * 0.12);
    const gain = master * SOUND_LEVEL[id] * (0.85 + this.rng() * 0.15);
    let length = 0.3;
    try {
      length = this.backend.play(id, { gain, pitch, strength });
    } catch {
      return false;
    }
    this.lastAny.set(id, now);
    this.lastPet.set(petKey, now);
    this.voiceEnds.push(now + Math.max(0.02, length));
    return true;
  }

  /**
   * Plays a voice line for `petId` (of `kind`) if allowed: unmuted, unlocked, past the voice gaps (6 s per pet,
   * 2.5 s across pets), under the shared 3-sound cap, and the line is loaded. Playback rate varies about +-4 % from
   * the engine's own seeded stream; a line with several variants picks one from the same stream (`variant` forces
   * one). `force` (preview) skips the gaps and the cap; `putDown` skips only the per-pet gap.
   */
  triggerVoice(
    petId: string,
    kind: PetKind,
    id: PetVoiceId,
    opts: { force?: boolean; gain?: number; putDown?: boolean; variant?: number } = {},
  ): boolean {
    const master = opts.gain ?? this.masterGain();
    if (master <= 0 || !this.backend.isReady()) return false;
    const variants = voiceVariants(kind, id).length;
    if (variants === 0) return false;
    const now = this.backend.now();
    if (!opts.force) {
      if (this.lastVoiceAny !== null && now - this.lastVoiceAny < VOICE_GAP_ANY_SEC) return false;
      const pet = this.lastVoicePet.get(petId);
      if (!opts.putDown && pet !== undefined && now - pet < VOICE_GAP_PET_SEC) return false;
      if (this.activeVoices(now) >= MAX_CONCURRENT_SOUNDS) return false;
    }
    const rate = 0.96 + this.rng() * 0.08;
    const variant = opts.variant !== undefined
      ? Math.max(0, Math.min(variants - 1, Math.floor(opts.variant)))
      : variants > 1 ? Math.min(variants - 1, Math.floor(this.rng() * variants)) : 0;
    let length = 0;
    try {
      length = this.backend.playVoice(kind, id, { gain: master * VOICE_LEVEL, rate, variant });
    } catch {
      return false;
    }
    // Not loaded (yet, or ever): nothing played, so no gap is spent.
    if (!(length > 0)) return false;
    this.lastVoiceAny = now;
    this.lastVoicePet.set(petId, now);
    this.voiceEnds.push(now + length);
    return true;
  }

  stopAll(): void {
    this.voiceEnds = [];
    this.backend.stopAll();
  }
}

// ---------------------------------------------------------------------------------------------
// Sample bank: lazily fetched + decoded voice files, cached; a failed load is remembered as silence.
// ---------------------------------------------------------------------------------------------

export type SampleStatus = 'idle' | 'loading' | 'ready' | 'failed';

export interface SampleBank<B> {
  /** The decoded buffer, or null (not loaded yet, or failed). Never throws. */
  get(url: string): B | null;
  status(url: string): SampleStatus;
  /** Starts loading `url` once (later calls share the same promise); resolves to the buffer, or null on failure. */
  load(url: string): Promise<B | null>;
}

/** `decode` fetches and decodes one file; tests pass a fake. Each url is fetched at most once. */
export function createSampleBank<B>(decode: (url: string) => Promise<B>): SampleBank<B> {
  type Entry = { status: SampleStatus; buffer: B | null; promise: Promise<B | null> | null };
  const entries = new Map<string, Entry>();
  return {
    get: (url) => entries.get(url)?.buffer ?? null,
    status: (url) => entries.get(url)?.status ?? 'idle',
    load(url) {
      const existing = entries.get(url);
      if (existing?.promise) return existing.promise;
      const entry: Entry = { status: 'loading', buffer: null, promise: null };
      entries.set(url, entry);
      let started: Promise<B>;
      try {
        started = decode(url);
      } catch (error) {
        started = Promise.reject(error);
      }
      entry.promise = started.then(
        (buffer) => { entry.status = 'ready'; entry.buffer = buffer; return buffer; },
        () => { entry.status = 'failed'; entry.buffer = null; return null; },
      );
      return entry.promise;
    },
  };
}

/**
 * Decodes `base` in the first format that works (`.ogg`, then `.mp3`): Safari / WebKit may not decode Ogg Vorbis.
 * Rejects only when every format fails. `decodeOne` fetches and decodes one url; tests pass a fake.
 */
export async function decodeFirstFormat<B>(
  base: string,
  decodeOne: (url: string) => Promise<B>,
  formats: readonly string[] = VOICE_FORMATS,
): Promise<B> {
  if (base.startsWith('blob:')) return decodeOne(base);
  let lastError: unknown = new Error(`voice ${base}: no formats`);
  for (const ext of formats) {
    try {
      return await decodeOne(`${base}.${ext}`);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

// ---------------------------------------------------------------------------------------------
// Web Audio backend (the synthesiser)
// ---------------------------------------------------------------------------------------------

type AudioContextCtor = new () => AudioContext;

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

let sharedCtx: AudioContext | null = null;
let sharedOut: GainNode | null = null;
let sharedNoise: AudioBuffer | null = null;
/** Voice lines go straight to the speakers: no low-pass (the recordings stay as the owner made them). */
let sharedVoiceOut: GainNode | null = null;
let sharedBank: SampleBank<AudioBuffer> | null = null;

function voiceBank(): SampleBank<AudioBuffer> | null {
  if (!sharedCtx) return null;
  if (!sharedBank) {
    const ctx = sharedCtx;
    sharedBank = createSampleBank<AudioBuffer>((base) => decodeFirstFormat(base, async (url) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`voice ${url}: ${res.status}`);
      return ctx.decodeAudioData(await res.arrayBuffer());
    }));
  }
  return sharedBank;
}

/** Starts loading every voice file (on the first gesture, once the AudioContext exists). */
function preloadVoices(): void {
  const bank = voiceBank();
  if (!bank) return;
  for (const kind of getAvailablePetKinds()) {
    for (const id of ['voice', 'voice_question', 'voice_hop'] as const) {
      for (const base of voiceVariants(kind, id)) void bank.load(base);
    }
  }
}
let unlockInstalled = false;

/** Creates (once) and resumes the shared AudioContext. Call only from a user gesture. Safe without Web Audio. */
export function unlockPetAudio(): void {
  const Ctor = audioContextCtor();
  if (!Ctor) return;
  try {
    if (!sharedCtx) {
      sharedCtx = new Ctor();
      const master = sharedCtx.createGain();
      master.gain.value = 1;
      // Soft top end: nothing here should be bright or sharp.
      const lp = sharedCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 6500;
      lp.Q.value = 0.5;
      master.connect(lp);
      lp.connect(sharedCtx.destination);
      sharedOut = master;
      sharedVoiceOut = sharedCtx.createGain();
      sharedVoiceOut.gain.value = 1;
      sharedVoiceOut.connect(sharedCtx.destination);
      const len = Math.floor(sharedCtx.sampleRate * 1.0);
      sharedNoise = sharedCtx.createBuffer(1, len, sharedCtx.sampleRate);
      const data = sharedNoise.getChannelData(0);
      const noiseRng = createVariationRng(0xa11ce);
      for (let i = 0; i < len; i++) data[i] = noiseRng() * 2 - 1;
    }
    if (sharedCtx.state === 'suspended') void sharedCtx.resume().catch(() => undefined);
    preloadVoices();
  } catch {
    sharedCtx = null;
    sharedOut = null;
  }
}

/** Unlocks audio on the first pointer or key press anywhere in this window (autoplay policy). */
function installUnlockListeners(): void {
  if (unlockInstalled || typeof window === 'undefined' || !audioContextCtor()) return;
  unlockInstalled = true;
  const onGesture = () => {
    unlockPetAudio();
    if (sharedCtx) {
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
    }
  };
  window.addEventListener('pointerdown', onGesture, true);
  window.addEventListener('keydown', onGesture, true);
}

function env(g: GainNode, t0: number, peak: number, attack: number, decay: number): void {
  const p = Math.max(0.0002, peak);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(p, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
}

function tone(ctx: AudioContext, out: AudioNode, type: OscillatorType, t0: number, f0: number, f1: number, glide: number,
  peak: number, attack: number, decay: number): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + glide);
  const g = ctx.createGain();
  env(g, t0, peak, attack, decay);
  o.connect(g);
  g.connect(out);
  o.start(t0);
  o.stop(t0 + attack + decay + 0.02);
  return o;
}

function noise(ctx: AudioContext, out: AudioNode, t0: number, filter: BiquadFilterType, f0: number, f1: number, q: number,
  peak: number, attack: number, decay: number): void {
  if (!sharedNoise) return;
  const src = ctx.createBufferSource();
  src.buffer = sharedNoise;
  const bq = ctx.createBiquadFilter();
  bq.type = filter;
  bq.Q.value = q;
  bq.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) bq.frequency.exponentialRampToValueAtTime(f1, t0 + attack + decay);
  const g = ctx.createGain();
  env(g, t0, peak, attack, decay);
  src.connect(bq);
  bq.connect(g);
  g.connect(out);
  const offset = (t0 * 7.31) % 0.5; // vary the grain without touching any RNG
  src.start(t0, offset);
  src.stop(t0 + attack + decay + 0.02);
}

/** Synthesises one sound into `out`; returns its length in seconds (all < 0.6 s). */
function synth(ctx: AudioContext, out: AudioNode, id: PetSoundId, o: PetSoundPlayOptions): number {
  const t = ctx.currentTime + 0.005;
  const p = o.pitch;
  const v = o.gain;
  switch (id) {
    case 'boing': {
      // A springy toy boing: a sine that sags then springs up, with a fast-decaying wobble.
      const s = Math.max(0.6, Math.min(1.8, o.strength));
      const base = 200 * p / Math.sqrt(s);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * 0.8, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.9, t + 0.09);
      osc.frequency.exponentialRampToValueAtTime(base * 1.35, t + 0.42);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 17;
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(base * 0.18, t);
      depth.gain.exponentialRampToValueAtTime(1, t + 0.4);
      lfo.connect(depth);
      depth.connect(osc.frequency);
      const g = ctx.createGain();
      env(g, t, v * Math.min(1.25, 0.8 + 0.25 * s), 0.008, 0.42);
      osc.connect(g);
      g.connect(out);
      osc.start(t); lfo.start(t);
      osc.stop(t + 0.45); lfo.stop(t + 0.45);
      tone(ctx, out, 'triangle', t, base * 2.4, base * 3.6, 0.09, v * 0.12, 0.008, 0.2);
      return 0.46;
    }
    case 'tap':
      // Soft felt thump: a low knock plus a breath of filtered noise.
      tone(ctx, out, 'sine', t, 240 * p, 120 * p, 0.07, v, 0.004, 0.09);
      noise(ctx, out, t, 'lowpass', 1400, 600, 0.7, v * 0.35, 0.003, 0.05);
      return 0.11;
    case 'swish':
      noise(ctx, out, t, 'bandpass', 900 * p, 3200 * p, 1.4, v, 0.05, 0.16);
      return 0.23;
    case 'crunch': {
      // Two or three tiny crumbs.
      const grains = 3;
      for (let i = 0; i < grains; i++) {
        noise(ctx, out, t + i * 0.028, 'bandpass', (2300 + i * 350) * p, 1800 * p, 1.6, v * (1 - i * 0.2), 0.002, 0.022);
      }
      return 0.1;
    }
    case 'whoosh':
      noise(ctx, out, t, 'bandpass', 380 * p, 1300 * p, 1.1, v, 0.06, 0.16);
      return 0.24;
    case 'pad':
      tone(ctx, out, 'sine', t, 190 * p, 110 * p, 0.08, v, 0.005, 0.1);
      noise(ctx, out, t, 'lowpass', 500, 260, 0.7, v * 0.4, 0.004, 0.06);
      return 0.12;
    case 'chirp':
      tone(ctx, out, 'sine', t, 880 * p, 1320 * p, 0.07, v, 0.008, 0.08);
      tone(ctx, out, 'sine', t + 0.09, 1175 * p, 1760 * p, 0.06, v * 0.85, 0.008, 0.09);
      return 0.2;
    case 'pip':
      tone(ctx, out, 'triangle', t, 1500 * p, 1650 * p, 0.03, v, 0.004, 0.05);
      return 0.07;
    case 'squeak': {
      const osc = tone(ctx, out, 'sine', t, 760 * p, 1500 * p, 0.07, v, 0.01, 0.16);
      osc.frequency.exponentialRampToValueAtTime(1250 * p, t + 0.17);
      return 0.19;
    }
    case 'zz':
      tone(ctx, out, 'sine', t, 520 * p, 430 * p, 0.14, v, 0.03, 0.14);
      tone(ctx, out, 'sine', t + 0.22, 470 * p, 390 * p, 0.14, v * 0.8, 0.03, 0.14);
      return 0.42;
    case 'lift':
      tone(ctx, out, 'sine', t, 520 * p, 820 * p, 0.1, v, 0.008, 0.11);
      return 0.13;
    case 'drop':
      tone(ctx, out, 'sine', t, 760 * p, 440 * p, 0.11, v, 0.008, 0.12);
      return 0.14;
    case 'tok':
      // Little wooden block.
      tone(ctx, out, 'sine', t, 560 * p, 520 * p, 0.05, v, 0.002, 0.08);
      tone(ctx, out, 'triangle', t, 1240 * p, 1180 * p, 0.05, v * 0.25, 0.002, 0.04);
      return 0.1;
    case 'shutter':
      noise(ctx, out, t, 'bandpass', 2400, 2000, 2, v, 0.002, 0.025);
      noise(ctx, out, t + 0.07, 'bandpass', 1900, 1600, 2, v * 0.8, 0.002, 0.03);
      return 0.11;
    default:
      return 0;
  }
}

/** The real backend. In environments without Web Audio (jsdom, SSR) it is permanently not ready. */
export function createWebAudioBackend(): PetSoundBackend {
  installUnlockListeners();
  const ready = () => !!sharedCtx && !!sharedOut && sharedCtx.state === 'running';
  return {
    isReady: ready,
    now: () => (sharedCtx ? sharedCtx.currentTime : (typeof performance !== 'undefined' ? performance.now() / 1000 : 0)),
    play(id, options) {
      if (!ready()) return 0;
      return synth(sharedCtx!, sharedOut!, id, options);
    },
    playVoice(kind, id, options) {
      const base = voiceVariants(kind, id)[options.variant];
      const bank = voiceBank();
      if (!base || !bank || !ready() || !sharedVoiceOut) return 0;
      const buffer = bank.get(base);
      if (!buffer) {
        void bank.load(base); // first use: load now, play next time (a failed load stays silent)
        return 0;
      }
      const ctx = sharedCtx!;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = options.rate;
      const g = ctx.createGain();
      g.gain.value = Math.max(0, options.gain);
      src.connect(g);
      g.connect(sharedVoiceOut);
      src.start();
      return buffer.duration / options.rate;
    },
    // One-shots are all under 0.6 s and stop themselves; there is no loop to stop.
    stopAll() { /* nothing held */ },
  };
}

// ---------------------------------------------------------------------------------------------
// The layer-facing director
// ---------------------------------------------------------------------------------------------

export interface DeskPetSoundsFrameInput {
  settings: { sounds?: boolean; soundVolume?: number; quiet: boolean };
  focusRunning: boolean;
  fullscreen: boolean;
  /** The live toy (for feather flick swishes), or null. */
  toy?: { kind: string; featherSpeed: number } | null;
  /** Ids of the pets on screen, so removed pets' trackers are dropped. */
  petIds: readonly string[];
}

/** Feather flick: swish when the wand speeds past this (px/s), re-armed once it slows below the lower value. */
export const FEATHER_SWISH_SPEED = 700;
export const FEATHER_REARM_SPEED = 250;

export interface DeskPetSounds {
  /** One pet's rendered frame. Queues cues; nothing plays until `endFrame`. Never throws. */
  observe(petId: string, kind: PetKind, frame: PetSoundFrame, dt: number): void;
  /** Applies the mix and plays this tick's cues. Never throws. */
  endFrame(input: DeskPetSoundsFrameInput): void;
  stopAll(): void;
  readonly engine: PetSoundEngine;
}

export function createDeskPetSounds(backend: PetSoundBackend = createWebAudioBackend(), options: { seed?: number } = {}): DeskPetSounds {
  const engine = new PetSoundEngine(backend, options);
  const tracks = new Map<string, PetSoundTrack | undefined>();
  let queue: { petId: string; kind: PetKind; cue: PetSoundCue }[] = [];
  let featherArmed = true;
  let onVisibility: (() => void) | null = null;
  if (typeof document !== 'undefined') {
    onVisibility = () => { if (document.hidden) engine.stopAll(); };
    document.addEventListener('visibilitychange', onVisibility);
  }
  return {
    engine,
    observe(petId, kind, frame, dt) {
      try {
        const res = stepPetSoundTrack(tracks.get(petId), frame, dt, kind);
        tracks.set(petId, res.track);
        for (const cue of res.cues) queue.push({ petId, kind, cue });
      } catch { /* sound must never break the pet loop */ }
    },
    endFrame(input) {
      try {
        engine.setMix({
          enabled: input.settings.sounds ?? DEFAULT_SOUNDS_ON,
          volume: input.settings.soundVolume ?? DEFAULT_SOUND_VOLUME,
          quiet: input.settings.quiet,
          focusRunning: input.focusRunning,
          fullscreen: input.fullscreen,
        });
        const toy = input.toy;
        if (toy && toy.kind === 'feather') {
          if (featherArmed && toy.featherSpeed >= FEATHER_SWISH_SPEED) {
            featherArmed = false;
            queue.push({ petId: 'toy', kind: 'little-vivi', cue: { id: 'swish' } });
          } else if (!featherArmed && toy.featherSpeed < FEATHER_REARM_SPEED) {
            featherArmed = true;
          }
        } else {
          featherArmed = true;
        }
        for (const id of Array.from(tracks.keys())) {
          if (!input.petIds.includes(id)) tracks.delete(id);
        }
        for (const q of queue) {
          const id = q.cue.id;
          if (id === 'voice' || id === 'voice_question' || id === 'voice_hop') engine.triggerVoice(q.petId, q.kind, id, { putDown: q.cue.putDown });
          else engine.trigger(q.petId, id, { strength: q.cue.strength, kind: q.kind });
        }
      } catch { /* ignore */ } finally {
        queue = [];
      }
    },
    stopAll() {
      try {
        engine.stopAll();
        tracks.clear();
        queue = [];
        if (onVisibility) document.removeEventListener('visibilitychange', onVisibility);
        onVisibility = null;
      } catch { /* ignore */ }
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Preview (dev page): play any sound once, ignoring the rate limiter and the on/off toggle.
// ---------------------------------------------------------------------------------------------

let previewBackend: PetSoundBackend | null = null;
let previewEngine: PetSoundEngine | null = null;

/**
 * Plays one sound right now at `volume` (0..1). Call from a click handler: it unlocks audio first.
 * Returns false when Web Audio is unavailable.
 */
export function previewPetSound(id: PetSoundId, volume: number = DEFAULT_SOUND_VOLUME, kind: PetKind = 'little-vivi'): boolean {
  unlockPetAudio();
  if (!previewBackend) previewBackend = createWebAudioBackend();
  if (!previewEngine) previewEngine = new PetSoundEngine(previewBackend);
  const backend = previewBackend;
  if (!backend.isReady()) {
    // A freshly created context resumes asynchronously; try again on the next frame.
    if (typeof window !== 'undefined' && audioContextCtor()) {
      window.setTimeout(() => { if (backend.isReady()) previewPetSound(id, volume, kind); }, 60);
    }
    return false;
  }
  const v = Math.max(0, Math.min(1, volume));
  return previewEngine.trigger('preview', id, { kind, force: true, gain: v });
}

/**
 * Preview: plays `kind`'s voice line once at `volume` (loads it first if needed). `variant` picks one of several
 * recordings (default: the first). Call from a click handler.
 */
export function previewPetVoice(kind: PetKind, id: PetVoiceId, volume: number = DEFAULT_SOUND_VOLUME, variant = 0): boolean {
  unlockPetAudio();
  if (!previewBackend) previewBackend = createWebAudioBackend();
  if (!previewEngine) previewEngine = new PetSoundEngine(previewBackend);
  const engine = previewEngine;
  const v = Math.max(0, Math.min(1, volume));
  if (engine.triggerVoice('preview', kind, id, { force: true, gain: v, variant })) return true;
  // Not ready or not loaded yet: wait for the load (or the context), then try once more.
  const base = voiceVariants(kind, id)[variant];
  const bank = voiceBank();
  if (base && bank) {
    void bank.load(base).then((buf) => {
      if (buf) window.setTimeout(() => engine.triggerVoice('preview', kind, id, { force: true, gain: v, variant }), 30);
    });
  }
  return false;
}

/** Plays one recorded pet call once, loading the selected voice first when needed. */
export async function playPetVoice(kind: PetKind, id: PetVoiceId, volume: number = DEFAULT_SOUND_VOLUME): Promise<boolean> {
  if (!voiceVariants(kind, id).length) return false;
  unlockPetAudio();
  if (!previewBackend) previewBackend = createWebAudioBackend();
  if (!previewEngine) previewEngine = new PetSoundEngine(previewBackend);
  const engine = previewEngine;
  const gain = Math.max(0, Math.min(1, volume));
  if (engine.triggerVoice('timer', kind, id, { force: true, gain })) return true;
  const base = voiceVariants(kind, id)[0];
  const bank = voiceBank();
  if (!base || !bank) return false;
  const sample = await bank.load(base).catch(() => undefined);
  if (!sample) return false;
  if (sharedCtx?.state === 'suspended') await sharedCtx.resume().catch(() => undefined);
  await new Promise<void>(resolve => window.setTimeout(resolve, 30));
  return engine.triggerVoice('timer', kind, id, { force: true, gain });
}
