/**
 * Shared audio controls for the desktop surfaces.
 *
 * Preferences live in localStorage so the small Tauri windows and the main
 * Command Deck agree immediately. Uploaded tracks live in a tiny IndexedDB
 * store because object URLs do not survive an app restart.
 */

export type BuiltInDesktopSound =
  | "chime"
  | "bell"
  | "pulse"
  | "marimba"
  | "knock"
  | "gong"
  | "arpeggio"
  | "ping"
  | "bloom";
export type SessionEndSound = BuiltInDesktopSound | "custom";
export type ExerciseReminderSound = SessionEndSound;
export type DueReminderSound = SessionEndSound;
export type DesktopAudioTrackSlot = "background" | "session-end" | "exercise-reminder" | "due-reminder";

export const DESKTOP_AUDIO_SOUND_OPTIONS: ReadonlyArray<{
  value: BuiltInDesktopSound;
  label: string;
}> = [
  { value: "chime", label: "Chime" },
  { value: "bell", label: "Bell" },
  { value: "pulse", label: "Pulse" },
  { value: "marimba", label: "Soft marimba" },
  { value: "knock", label: "Wood knock" },
  { value: "gong", label: "Low gong" },
  { value: "arpeggio", label: "Short arpeggio" },
  { value: "ping", label: "Rising ping" },
  { value: "bloom", label: "Soft bloom" },
];

export interface DesktopAudioTrack {
  id: string;
  name: string;
  size: number;
  type: string;
}

export interface DesktopAudioSettings {
  soundEnabled: boolean;
  soundVolume: number;
  sessionEndSound: SessionEndSound;
  sessionEndName: string | null;
  exerciseReminderSound: ExerciseReminderSound;
  exerciseReminderName: string | null;
  dueReminderSound: DueReminderSound;
  dueReminderName: string | null;
  musicVolume: number;
  musicLoop: boolean;
  /** The selected track survives closing the orb. */
  musicCurrentTrackId: string | null;
  /** Kept for migration from the first single-track player. */
  musicName: string | null;
}

export interface DesktopAudioState {
  musicPlaying: boolean;
  musicAvailable: boolean;
  sessionEndAvailable: boolean;
  musicTracks: DesktopAudioTrack[];
  musicCurrentTrackId: string | null;
  musicCurrentIndex: number;
  exerciseReminderAvailable: boolean;
  dueReminderAvailable: boolean;
}

export const DESKTOP_AUDIO_SETTINGS_KEY = "lifequest.desktop.audio.settings";
export const DESKTOP_AUDIO_SETTINGS_EVENT = "lifequest.desktop.audio.settings-changed";

const AUDIO_DB_NAME = "lifequest-desktop-audio";
const AUDIO_DB_VERSION = 2;
const TRACK_STORE = "tracks";
const MUSIC_TRACK_STORE = "musicTracks";
const SILENCE = 0.0001;

const DEFAULT_SETTINGS: DesktopAudioSettings = {
  soundEnabled: true,
  soundVolume: 0.7,
  sessionEndSound: "chime",
  sessionEndName: null,
  exerciseReminderSound: "pulse",
  exerciseReminderName: null,
  dueReminderSound: "ping",
  dueReminderName: null,
  musicVolume: 0.24,
  musicLoop: true,
  musicCurrentTrackId: null,
  musicName: null,
};

let audioContext: AudioContext | null = null;
let musicAudio: HTMLAudioElement | null = null;
let musicObjectUrl: string | null = null;
let musicTrackId: string | null = null;
let sessionEndAudio: HTMLAudioElement | null = null;
let sessionEndObjectUrl: string | null = null;
let exerciseReminderAudio: HTMLAudioElement | null = null;
let exerciseReminderObjectUrl: string | null = null;
let dueReminderAudio: HTMLAudioElement | null = null;
let dueReminderObjectUrl: string | null = null;
let audioState: DesktopAudioState = {
  musicPlaying: false,
  musicAvailable: false,
  sessionEndAvailable: false,
  musicTracks: [],
  musicCurrentTrackId: null,
  musicCurrentIndex: -1,
  exerciseReminderAvailable: false,
  dueReminderAvailable: false,
};

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function clampVolume(value: unknown, fallback: number): number {
  const numeric = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(1, Math.max(0, numeric));
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isBuiltInDesktopSound(value: unknown): value is BuiltInDesktopSound {
  return DESKTOP_AUDIO_SOUND_OPTIONS.some((option) => option.value === value);
}

function normalizeSettings(value: unknown): DesktopAudioSettings {
  const candidate = value && typeof value === "object" ? value as Partial<DesktopAudioSettings> : {};
  const sessionEndSound = candidate.sessionEndSound === "custom"
    || isBuiltInDesktopSound(candidate.sessionEndSound)
    ? candidate.sessionEndSound
    : "chime";
  const exerciseReminderSound = candidate.exerciseReminderSound === "custom"
    || isBuiltInDesktopSound(candidate.exerciseReminderSound)
    ? candidate.exerciseReminderSound
    : "pulse";
  const dueReminderSound = candidate.dueReminderSound === "custom"
    || isBuiltInDesktopSound(candidate.dueReminderSound)
    ? candidate.dueReminderSound
    : DEFAULT_SETTINGS.dueReminderSound;
  return {
    soundEnabled: candidate.soundEnabled !== false,
    soundVolume: clampVolume(candidate.soundVolume, DEFAULT_SETTINGS.soundVolume),
    sessionEndSound,
    sessionEndName: readString(candidate.sessionEndName),
    exerciseReminderSound,
    exerciseReminderName: readString(candidate.exerciseReminderName),
    dueReminderSound,
    dueReminderName: readString(candidate.dueReminderName),
    musicVolume: clampVolume(candidate.musicVolume, DEFAULT_SETTINGS.musicVolume),
    musicLoop: candidate.musicLoop !== false,
    musicCurrentTrackId: readString(candidate.musicCurrentTrackId),
    musicName: readString(candidate.musicName),
  };
}

export function readDesktopAudioSettings(): DesktopAudioSettings {
  if (!isBrowser()) return { ...DEFAULT_SETTINGS };
  try {
    const stored = window.localStorage.getItem(DESKTOP_AUDIO_SETTINGS_KEY);
    return stored ? normalizeSettings(JSON.parse(stored)) : { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function notify(): void {
  if (!isBrowser()) return;
  window.dispatchEvent(new CustomEvent(DESKTOP_AUDIO_SETTINGS_EVENT, {
    detail: { settings: readDesktopAudioSettings(), state: audioState },
  }));
}

export function updateDesktopAudioSettings(
  patch: Partial<DesktopAudioSettings>,
): DesktopAudioSettings {
  const next = normalizeSettings({ ...readDesktopAudioSettings(), ...patch });
  if (!isBrowser()) return next;
  try {
    window.localStorage.setItem(DESKTOP_AUDIO_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // The in-memory audio session still works when storage is unavailable.
  }
  if (musicAudio) {
    musicAudio.volume = next.musicVolume;
    musicAudio.loop = next.musicLoop;
  }
  notify();
  return next;
}

export function subscribeDesktopAudio(listener: (settings: DesktopAudioSettings, state: DesktopAudioState) => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handle = (event: Event) => {
    const detail = (event as CustomEvent<{ settings?: DesktopAudioSettings; state?: DesktopAudioState }>).detail;
    listener(detail?.settings ?? readDesktopAudioSettings(), detail?.state ?? audioState);
  };
  window.addEventListener(DESKTOP_AUDIO_SETTINGS_EVENT, handle);
  return () => window.removeEventListener(DESKTOP_AUDIO_SETTINGS_EVENT, handle);
}

function getAudioContext(): AudioContext | null {
  if (!isBrowser()) return null;
  if (audioContext?.state === "closed") audioContext = null;
  if (audioContext) return audioContext;
  const Constructor = window.AudioContext
    || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Constructor) return null;
  try {
    audioContext = new Constructor();
    return audioContext;
  } catch {
    return null;
  }
}

export function primeDesktopAudio(): void {
  const context = getAudioContext();
  if (!context) return;
  if (context.state === "suspended") void context.resume().catch(() => undefined);
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  gain.gain.setValueAtTime(SILENCE, context.currentTime);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.02);
}

function playBuiltInSessionEndSound(sound: BuiltInDesktopSound, volume: number): void {
  const context = getAudioContext();
  if (!context) return;
  const startAt = context.currentTime + 0.03;
  const sequences: Record<BuiltInDesktopSound, { frequency: number; delay: number; duration: number; type: OscillatorType }[]> = {
    chime: [
      { frequency: 523.25, delay: 0, duration: 0.38, type: "triangle" },
      { frequency: 659.25, delay: 0.14, duration: 0.38, type: "triangle" },
      { frequency: 783.99, delay: 0.28, duration: 0.48, type: "triangle" },
    ],
    bell: [
      { frequency: 783.99, delay: 0, duration: 0.72, type: "sine" },
      { frequency: 1046.5, delay: 0.08, duration: 0.62, type: "sine" },
      { frequency: 1318.51, delay: 0.18, duration: 0.56, type: "sine" },
    ],
    pulse: [
      { frequency: 220, delay: 0, duration: 0.34, type: "triangle" },
      { frequency: 330, delay: 0.24, duration: 0.34, type: "triangle" },
      { frequency: 440, delay: 0.48, duration: 0.5, type: "triangle" },
    ],
    marimba: [
      { frequency: 392, delay: 0, duration: 0.28, type: "sine" },
      { frequency: 523.25, delay: 0.18, duration: 0.34, type: "sine" },
    ],
    knock: [
      { frequency: 180, delay: 0, duration: 0.12, type: "square" },
      { frequency: 145, delay: 0.11, duration: 0.16, type: "square" },
    ],
    gong: [
      { frequency: 130.81, delay: 0, duration: 1.02, type: "sine" },
      { frequency: 261.63, delay: 0.04, duration: 0.72, type: "sine" },
    ],
    arpeggio: [
      { frequency: 261.63, delay: 0, duration: 0.24, type: "triangle" },
      { frequency: 329.63, delay: 0.11, duration: 0.24, type: "triangle" },
      { frequency: 392, delay: 0.22, duration: 0.24, type: "triangle" },
      { frequency: 523.25, delay: 0.33, duration: 0.34, type: "triangle" },
    ],
    ping: [
      { frequency: 440, delay: 0, duration: 0.24, type: "sine" },
      { frequency: 554.37, delay: 0.13, duration: 0.28, type: "sine" },
      { frequency: 659.25, delay: 0.26, duration: 0.38, type: "sine" },
    ],
    bloom: [
      { frequency: 349.23, delay: 0, duration: 0.42, type: "triangle" },
      { frequency: 415.3, delay: 0.16, duration: 0.48, type: "triangle" },
      { frequency: 523.25, delay: 0.32, duration: 0.56, type: "triangle" },
    ],
  };

  sequences[sound].forEach(({ frequency, delay, duration, type }) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const noteStart = startAt + delay;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, noteStart);
    gain.gain.setValueAtTime(SILENCE, noteStart);
    gain.gain.exponentialRampToValueAtTime(Math.max(SILENCE, 0.2 * volume), noteStart + 0.025);
    gain.gain.exponentialRampToValueAtTime(SILENCE, noteStart + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(noteStart);
    oscillator.stop(noteStart + duration + 0.02);
  });
}

async function openAudioDb(): Promise<IDBDatabase | null> {
  if (!isBrowser() || !window.indexedDB) return null;
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(AUDIO_DB_NAME, AUDIO_DB_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(TRACK_STORE)) {
          request.result.createObjectStore(TRACK_STORE, { keyPath: "slot" });
        }
        if (!request.result.objectStoreNames.contains(MUSIC_TRACK_STORE)) {
          request.result.createObjectStore(MUSIC_TRACK_STORE, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

interface StoredAudioTrack {
  slot: DesktopAudioTrackSlot;
  blob: Blob;
  name: string;
}

interface StoredMusicTrack extends DesktopAudioTrack {
  blob: Blob;
  order: number;
}

async function readTrack(slot: DesktopAudioTrackSlot): Promise<StoredAudioTrack | null> {
  const db = await openAudioDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const request = db.transaction(TRACK_STORE, "readonly").objectStore(TRACK_STORE).get(slot);
    request.onsuccess = () => resolve((request.result as StoredAudioTrack | undefined) ?? null);
    request.onerror = () => resolve(null);
  });
}

async function writeTrack(slot: DesktopAudioTrackSlot, file: Blob, name: string): Promise<boolean> {
  const db = await openAudioDb();
  if (!db) return false;
  return new Promise((resolve) => {
    const request = db.transaction(TRACK_STORE, "readwrite").objectStore(TRACK_STORE).put({ slot, blob: file, name });
    request.onsuccess = () => resolve(true);
    request.onerror = () => resolve(false);
  });
}

function makeTrackId(): string {
  if (isBrowser() && window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `music-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function readMusicTracks(): Promise<StoredMusicTrack[]> {
  const db = await openAudioDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const request = db.transaction(MUSIC_TRACK_STORE, "readonly").objectStore(MUSIC_TRACK_STORE).getAll();
    request.onsuccess = () => resolve((request.result as StoredMusicTrack[]).sort((a, b) => a.order - b.order));
    request.onerror = () => resolve([]);
  });
}

async function readMusicTrack(id: string): Promise<StoredMusicTrack | null> {
  const db = await openAudioDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const request = db.transaction(MUSIC_TRACK_STORE, "readonly").objectStore(MUSIC_TRACK_STORE).get(id);
    request.onsuccess = () => resolve((request.result as StoredMusicTrack | undefined) ?? null);
    request.onerror = () => resolve(null);
  });
}

async function writeMusicTracks(tracks: StoredMusicTrack[]): Promise<boolean> {
  const db = await openAudioDb();
  if (!db) return false;
  return new Promise((resolve) => {
    const transaction = db.transaction(MUSIC_TRACK_STORE, "readwrite");
    const store = transaction.objectStore(MUSIC_TRACK_STORE);
    tracks.forEach((track) => store.put(track));
    transaction.oncomplete = () => resolve(true);
    transaction.onerror = () => resolve(false);
    transaction.onabort = () => resolve(false);
  });
}

async function deleteMusicTracks(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await openAudioDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const transaction = db.transaction(MUSIC_TRACK_STORE, "readwrite");
    const store = transaction.objectStore(MUSIC_TRACK_STORE);
    ids.forEach((id) => store.delete(id));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => resolve();
    transaction.onabort = () => resolve();
  });
}

async function removeTrack(slot: DesktopAudioTrackSlot): Promise<void> {
  const db = await openAudioDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const request = db.transaction(TRACK_STORE, "readwrite").objectStore(TRACK_STORE).delete(slot);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
  });
}

function toTrackMetadata(track: StoredMusicTrack): DesktopAudioTrack {
  return { id: track.id, name: track.name, size: track.size, type: track.type };
}

function setMusicState(tracks: StoredMusicTrack[], currentTrackId: string | null, musicPlaying = audioState.musicPlaying): void {
  const metadata = tracks.map(toTrackMetadata);
  const currentIndex = currentTrackId ? metadata.findIndex((track) => track.id === currentTrackId) : -1;
  audioState = {
    ...audioState,
    musicPlaying: musicPlaying && currentIndex >= 0,
    musicAvailable: metadata.length > 0,
    musicTracks: metadata,
    musicCurrentTrackId: currentIndex >= 0 ? currentTrackId : metadata[0]?.id ?? null,
    musicCurrentIndex: currentIndex >= 0 ? currentIndex : metadata.length > 0 ? 0 : -1,
  };
}

export async function hydrateDesktopAudioState(): Promise<DesktopAudioState> {
  let musicTracks = await readMusicTracks();
  const [legacyMusic, sessionEnd, exerciseReminder, dueReminder] = await Promise.all([
    musicTracks.length === 0 ? readTrack("background") : Promise.resolve(null),
    readTrack("session-end"),
    readTrack("exercise-reminder"),
    readTrack("due-reminder"),
  ]);

  // v1 stored one background track under the generic `tracks` store. Preserve
  // it as the first playlist item instead of making the upgrade destructive.
  if (musicTracks.length === 0 && legacyMusic) {
    const migrated: StoredMusicTrack = {
      id: "music-legacy-background",
      name: legacyMusic.name,
      size: legacyMusic.blob.size,
      type: legacyMusic.blob.type,
      blob: legacyMusic.blob,
      order: Date.now(),
    };
    if (await writeMusicTracks([migrated])) {
      await removeTrack("background");
      musicTracks = [migrated];
    }
  }

  const settings = readDesktopAudioSettings();
  const playingId = musicAudio && !musicAudio.paused && !musicAudio.ended ? musicTrackId : null;
  const liveId = playingId && musicTracks.some((track) => track.id === playingId) ? playingId : null;
  const selectedId = liveId ?? (musicTracks.some((track) => track.id === settings.musicCurrentTrackId)
    ? settings.musicCurrentTrackId
    : musicTracks[0]?.id ?? null);
  // Refreshing a menu reads metadata; it must not turn an actively playing radio into a paused one.
  setMusicState(musicTracks, selectedId, Boolean(liveId));
  const selected = musicTracks.find((track) => track.id === selectedId);
  audioState = {
    ...audioState,
    sessionEndAvailable: Boolean(sessionEnd),
    exerciseReminderAvailable: Boolean(exerciseReminder),
    dueReminderAvailable: Boolean(dueReminder),
  };
  updateDesktopAudioSettings({
    musicCurrentTrackId: selectedId,
    musicName: selected?.name ?? null,
  });
  notify();
  return getDesktopAudioState();
}

export function getDesktopAudioState(): DesktopAudioState {
  return { ...audioState, musicTracks: audioState.musicTracks.map((track) => ({ ...track })) };
}

/** Observe only the playing track. The element keeps its normal output path. */
export function createBackgroundMusicMeter() {
  const audio = musicAudio as (HTMLAudioElement & { captureStream?: () => MediaStream }) | null;
  if (!audio || audio.paused || !audio.captureStream) return null;
  const context = getAudioContext();
  if (!context) return null;
  const stream = audio.captureStream();
  if (!stream.getAudioTracks().length) {
    stream.getTracks().forEach(track => track.stop());
    return null;
  }
  const input = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.2;
  input.connect(analyser);
  if (context.state === "suspended") void context.resume().catch(() => undefined);
  const bins = new Float32Array(analyser.frequencyBinCount);
  const hz = context.sampleRate / analyser.fftSize;
  const band = (low: number, high: number, gain: number) => {
    let peak = -Infinity;
    for (let i = Math.ceil(low / hz); i < Math.min(bins.length, Math.ceil(high / hz)); i++) {
      peak = Math.max(peak, bins[i]);
    }
    return Math.round(255 * Math.min(1, Math.sqrt(Math.max(0, 10 ** (peak / 20) - 0.00005)) * gain));
  };
  return {
    current: () => audio === musicAudio && !audio.paused && !audio.ended,
    sample: () => {
      analyser.getFloatFrequencyData(bins);
      return { bass: band(35, 210, 7), treble: band(1800, 8500, 18) };
    },
    close: () => {
      input.disconnect();
      analyser.disconnect();
      stream.getTracks().forEach(track => track.stop());
    },
  };
}

function releaseMusicAudio(): void {
  musicAudio?.pause();
  musicAudio = null;
  musicTrackId = null;
  if (musicObjectUrl) URL.revokeObjectURL(musicObjectUrl);
  musicObjectUrl = null;
  audioState = { ...audioState, musicPlaying: false };
}

export async function saveBackgroundMusic(
  files: readonly (Blob & { name?: string })[] | (Blob & { name?: string }),
): Promise<boolean> {
  const selectedFiles = Array.isArray(files) ? files : [files];
  if (selectedFiles.length === 0) return false;
  const existing = await readMusicTracks();
  const baseOrder = Date.now() * 1000;
  const additions: StoredMusicTrack[] = selectedFiles.map((file, index) => ({
    id: makeTrackId(),
    name: file.name || `Background track ${existing.length + index + 1}`,
    size: file.size,
    type: file.type || "audio/*",
    blob: file,
    order: baseOrder + index,
  }));
  const tracks = [...existing, ...additions];
  if (!await writeMusicTracks(additions)) return false;
  const settings = readDesktopAudioSettings();
  const currentTrackId = settings.musicCurrentTrackId && tracks.some((track) => track.id === settings.musicCurrentTrackId)
    ? settings.musicCurrentTrackId
    : additions[0]?.id ?? tracks[0]?.id ?? null;
  setMusicState(tracks, currentTrackId);
  updateDesktopAudioSettings({
    musicCurrentTrackId: currentTrackId,
    musicName: tracks.find((track) => track.id === currentTrackId)?.name ?? null,
  });
  notify();
  return true;
}

export async function clearBackgroundMusic(trackId?: string): Promise<void> {
  const tracks = await readMusicTracks();
  const ids = trackId ? [trackId] : tracks.map((track) => track.id);
  const remaining = trackId ? tracks.filter((track) => track.id !== trackId) : [];
  await deleteMusicTracks(ids);
  const settings = readDesktopAudioSettings();
  const currentWasRemoved = !settings.musicCurrentTrackId || ids.includes(settings.musicCurrentTrackId);
  const currentTrackId = currentWasRemoved
    ? remaining[0]?.id ?? null
    : settings.musicCurrentTrackId;
  if (currentWasRemoved) releaseMusicAudio();
  setMusicState(remaining, currentTrackId, currentWasRemoved ? false : audioState.musicPlaying);
  updateDesktopAudioSettings({
    musicCurrentTrackId: currentTrackId,
    musicName: remaining.find((track) => track.id === currentTrackId)?.name ?? null,
  });
  notify();
}

function ensureMusicAudio(track: StoredMusicTrack): HTMLAudioElement {
  if (musicAudio && musicTrackId === track.id) return musicAudio;
  releaseMusicAudio();
  musicObjectUrl = URL.createObjectURL(track.blob);
  musicTrackId = track.id;
  musicAudio = new Audio(musicObjectUrl);
  musicAudio.preload = "auto";
  musicAudio.addEventListener("ended", () => {
    void advanceBackgroundMusic(1);
  });
  return musicAudio;
}

export async function playBackgroundMusic(trackId?: string): Promise<boolean> {
  const tracks = await readMusicTracks();
  if (tracks.length === 0 || !isBrowser()) return false;
  const settings = readDesktopAudioSettings();
  const selectedId = trackId
    ?? (settings.musicCurrentTrackId && tracks.some((track) => track.id === settings.musicCurrentTrackId) ? settings.musicCurrentTrackId : tracks[0].id);
  const track = tracks.find((candidate) => candidate.id === selectedId) ?? tracks[0];
  const audio = ensureMusicAudio(track);
  audio.volume = settings.musicVolume;
  // Playlist looping is handled by the ended event so repeat means repeat the
  // queue, not trap the listener on a single file.
  audio.loop = false;
  try {
    await audio.play();
    if (audio !== musicAudio || audio.paused || audio.ended) return false;
    setMusicState(tracks, track.id, true);
    updateDesktopAudioSettings({ musicCurrentTrackId: track.id, musicName: track.name });
    notify();
    return true;
  } catch {
    return false;
  }
}

export async function advanceBackgroundMusic(direction: 1 | -1): Promise<boolean> {
  const tracks = audioState.musicTracks;
  if (tracks.length === 0) return false;
  const currentIndex = Math.max(0, audioState.musicCurrentIndex);
  let nextIndex = currentIndex + direction;
  if (nextIndex >= tracks.length) {
    if (!readDesktopAudioSettings().musicLoop) {
      stopBackgroundMusic();
      return false;
    }
    nextIndex = 0;
  }
  if (nextIndex < 0) nextIndex = readDesktopAudioSettings().musicLoop ? tracks.length - 1 : 0;
  return playBackgroundMusic(tracks[nextIndex].id);
}

export async function previousBackgroundMusic(): Promise<boolean> {
  if (musicAudio && musicAudio.currentTime > 3) {
    musicAudio.currentTime = 0;
    return true;
  }
  return advanceBackgroundMusic(-1);
}

export function pauseBackgroundMusic(): void {
  musicAudio?.pause();
  audioState = { ...audioState, musicPlaying: false };
  notify();
}

export function stopBackgroundMusic(): void {
  if (musicAudio) {
    musicAudio.pause();
    musicAudio.currentTime = 0;
  }
  audioState = { ...audioState, musicPlaying: false };
  notify();
}

export async function saveSessionEndSound(file: Blob & { name?: string }): Promise<boolean> {
  const name = file.name || "Session end sound";
  const saved = await writeTrack("session-end", file, name);
  if (!saved) return false;
  if (sessionEndObjectUrl) URL.revokeObjectURL(sessionEndObjectUrl);
  sessionEndAudio?.pause();
  sessionEndAudio = null;
  sessionEndObjectUrl = null;
  audioState = { ...audioState, sessionEndAvailable: true };
  updateDesktopAudioSettings({ sessionEndSound: "custom", sessionEndName: name });
  notify();
  return true;
}

export async function clearSessionEndSound(): Promise<void> {
  await removeTrack("session-end");
  if (sessionEndObjectUrl) URL.revokeObjectURL(sessionEndObjectUrl);
  sessionEndAudio?.pause();
  sessionEndAudio = null;
  sessionEndObjectUrl = null;
  audioState = { ...audioState, sessionEndAvailable: false };
  updateDesktopAudioSettings({ sessionEndSound: "chime", sessionEndName: null });
  notify();
}

export async function saveExerciseReminderSound(file: Blob & { name?: string }): Promise<boolean> {
  const name = file.name || "Exercise reminder sound";
  const saved = await writeTrack("exercise-reminder", file, name);
  if (!saved) return false;
  if (exerciseReminderObjectUrl) URL.revokeObjectURL(exerciseReminderObjectUrl);
  exerciseReminderAudio?.pause();
  exerciseReminderAudio = null;
  exerciseReminderObjectUrl = null;
  audioState = { ...audioState, exerciseReminderAvailable: true };
  updateDesktopAudioSettings({ exerciseReminderSound: "custom", exerciseReminderName: name });
  notify();
  return true;
}

export async function clearExerciseReminderSound(): Promise<void> {
  await removeTrack("exercise-reminder");
  if (exerciseReminderObjectUrl) URL.revokeObjectURL(exerciseReminderObjectUrl);
  exerciseReminderAudio?.pause();
  exerciseReminderAudio = null;
  exerciseReminderObjectUrl = null;
  audioState = { ...audioState, exerciseReminderAvailable: false };
  updateDesktopAudioSettings({ exerciseReminderSound: "pulse", exerciseReminderName: null });
  notify();
}

export async function saveDueReminderSound(file: Blob & { name?: string }): Promise<boolean> {
  const name = file.name || "Due reminder sound";
  const saved = await writeTrack("due-reminder", file, name);
  if (!saved) return false;
  if (dueReminderObjectUrl) URL.revokeObjectURL(dueReminderObjectUrl);
  dueReminderAudio?.pause();
  dueReminderAudio = null;
  dueReminderObjectUrl = null;
  audioState = { ...audioState, dueReminderAvailable: true };
  updateDesktopAudioSettings({ dueReminderSound: "custom", dueReminderName: name });
  notify();
  return true;
}

export async function clearDueReminderSound(): Promise<void> {
  await removeTrack("due-reminder");
  if (dueReminderObjectUrl) URL.revokeObjectURL(dueReminderObjectUrl);
  dueReminderAudio?.pause();
  dueReminderAudio = null;
  dueReminderObjectUrl = null;
  audioState = { ...audioState, dueReminderAvailable: false };
  updateDesktopAudioSettings({ dueReminderSound: "ping", dueReminderName: null });
  notify();
}

async function playCustomDueReminderSound(volume: number): Promise<boolean> {
  const track = await readTrack("due-reminder");
  if (!track || !isBrowser()) return false;
  if (!dueReminderAudio || !dueReminderObjectUrl) {
    dueReminderObjectUrl = URL.createObjectURL(track.blob);
    dueReminderAudio = new Audio(dueReminderObjectUrl);
    dueReminderAudio.preload = "auto";
  }
  dueReminderAudio.volume = volume;
  dueReminderAudio.currentTime = 0;
  try {
    await dueReminderAudio.play();
    return true;
  } catch {
    return false;
  }
}

async function playCustomSessionEndSound(volume: number): Promise<boolean> {
  const track = await readTrack("session-end");
  if (!track || !isBrowser()) return false;
  if (!sessionEndAudio || !sessionEndObjectUrl) {
    sessionEndObjectUrl = URL.createObjectURL(track.blob);
    sessionEndAudio = new Audio(sessionEndObjectUrl);
    sessionEndAudio.preload = "auto";
  }
  sessionEndAudio.volume = volume;
  sessionEndAudio.currentTime = 0;
  try {
    await sessionEndAudio.play();
    return true;
  } catch {
    return false;
  }
}

async function playCustomExerciseReminderSound(volume: number): Promise<boolean> {
  const track = await readTrack("exercise-reminder");
  if (!track || !isBrowser()) return false;
  if (!exerciseReminderAudio || !exerciseReminderObjectUrl) {
    exerciseReminderObjectUrl = URL.createObjectURL(track.blob);
    exerciseReminderAudio = new Audio(exerciseReminderObjectUrl);
    exerciseReminderAudio.preload = "auto";
  }
  exerciseReminderAudio.volume = volume;
  exerciseReminderAudio.currentTime = 0;
  try {
    await exerciseReminderAudio.play();
    return true;
  } catch {
    return false;
  }
}

export async function playSessionEndSound(): Promise<void> {
  const settings = readDesktopAudioSettings();
  if (!settings.soundEnabled) return;
  if (settings.sessionEndSound === "custom" && await playCustomSessionEndSound(settings.soundVolume)) return;
  const context = getAudioContext();
  if (context?.state === "suspended") await context.resume().catch(() => undefined);
  const fallback = settings.sessionEndSound === "custom" ? "chime" : settings.sessionEndSound;
  playBuiltInSessionEndSound(fallback, settings.soundVolume);
}

export async function playExerciseReminderSound(): Promise<void> {
  const settings = readDesktopAudioSettings();
  if (!settings.soundEnabled) return;
  if (settings.exerciseReminderSound === "custom" && await playCustomExerciseReminderSound(settings.soundVolume)) return;
  const context = getAudioContext();
  if (context?.state === "suspended") await context.resume().catch(() => undefined);
  const fallback = settings.exerciseReminderSound === "custom" ? "pulse" : settings.exerciseReminderSound;
  playBuiltInSessionEndSound(fallback, settings.soundVolume);
}

export async function playDueReminderSound(): Promise<void> {
  const settings = readDesktopAudioSettings();
  if (!settings.soundEnabled) return;
  if (settings.dueReminderSound === "custom" && await playCustomDueReminderSound(settings.soundVolume)) return;
  const context = getAudioContext();
  if (context?.state === "suspended") await context.resume().catch(() => undefined);
  // A custom file that has gone missing must still make a noise: a reminder
  // that silently does nothing is worse than one in the wrong tone.
  const fallback = settings.dueReminderSound === "custom" ? "ping" : settings.dueReminderSound;
  playBuiltInSessionEndSound(fallback, settings.soundVolume);
}
