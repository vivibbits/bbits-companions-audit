import React from 'react';
import {
  DESKTOP_AUDIO_SOUND_OPTIONS,
  getDesktopAudioState,
  hydrateDesktopAudioState,
  pauseBackgroundMusic,
  playBackgroundMusic,
  playSessionEndSound,
  primeDesktopAudio,
  readDesktopAudioSettings,
  saveBackgroundMusic,
  saveSessionEndSound,
  subscribeDesktopAudio,
  updateDesktopAudioSettings,
  type SessionEndSound,
} from '../lib/desktop/desktopAudio';
import { getPetKind, type PetKind } from '../lib/desktop/pet/petKinds';
import { playPetVoice, previewPetSound, unlockPetAudio, voiceVariants } from '../lib/desktop/pet/petSound';
import { useDeskPetSettings, type DeskPetSettings } from '../lib/desktop/pet/settings';

const preferenceKey = 'lifequest-companion-timer-audio-v1';
const modes = ['alarm', 'music', 'pet', 'silent'] as const;
type Mode = typeof modes[number];
interface TimerAudio {
  mode: Mode;
  petId: string | null;
  trackId: string | null;
}

export function readTimerAudio(): TimerAudio {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey) ?? 'null') as Partial<TimerAudio> | null;
    return {
      mode: saved?.mode && modes.includes(saved.mode) ? saved.mode : 'alarm',
      petId: typeof saved?.petId === 'string' ? saved.petId : null,
      trackId: typeof saved?.trackId === 'string' ? saved.trackId : null,
    };
  } catch {
    return { mode: 'alarm', petId: null, trackId: null };
  }
}

function voiceSlot(kind: PetKind) {
  return voiceVariants(kind, 'voice_hop').length ? 'voice_hop' : 'voice';
}

export function primeTimerAudio(): void {
  primeDesktopAudio();
  unlockPetAudio();
}

export async function notifyTimer(
  choice: TimerAudio,
  pets: DeskPetSettings,
  animatePet?: (id: string) => void,
): Promise<void> {
  if (choice.mode === 'silent') return;
  if (choice.mode === 'pet' && pets.enabled) {
    const pet = pets.pets.find(entry => entry.id === choice.petId) ?? pets.pets[0];
    if (pet) {
      animatePet?.(pet.id);
      const volume = readDesktopAudioSettings().soundVolume;
      if (!await playPetVoice(pet.kind, voiceSlot(pet.kind), volume)) {
        previewPetSound('chirp', volume, pet.kind);
      }
      return;
    }
  }
  if (choice.mode === 'music' && await playBackgroundMusic(choice.trackId ?? undefined)) return;
  await playSessionEndSound();
}

export function AudioControls({ close, callPet }: { close: () => void; callPet?: (id: string) => void }) {
  const [choice, setChoice] = React.useState(readTimerAudio);
  const [audio, setAudio] = React.useState(readDesktopAudioSettings);
  const [player, setPlayer] = React.useState(getDesktopAudioState);
  const [message, setMessage] = React.useState('');
  const { settings: pets } = useDeskPetSettings();
  const selectedPet = pets.pets.find(entry => entry.id === choice.petId) ?? pets.pets[0];
  const trackId = player.musicTracks.find(track => track.id === choice.trackId)?.id
    ?? player.musicCurrentTrackId ?? player.musicTracks[0]?.id ?? '';

  React.useEffect(() => {
    const unsubscribe = subscribeDesktopAudio((settings, state) => { setAudio(settings); setPlayer(state); });
    void hydrateDesktopAudioState().catch(() => setMessage('Could not load saved audio.'));
    return unsubscribe;
  }, []);

  function select(patch: Partial<TimerAudio>) {
    const next = { ...choice, ...patch };
    setChoice(next);
    localStorage.setItem(preferenceKey, JSON.stringify(next));
  }

  async function importAudio(files: File[], save: (files: File[]) => Promise<boolean>) {
    if (!files.length) return;
    setMessage('');
    try {
      if (!await save(files)) setMessage('Could not save the audio file.');
    } catch {
      setMessage('Could not save the audio file.');
    }
  }

  const selectedTrackPlaying = player.musicPlaying && player.musicCurrentTrackId === trackId;
  return <section className="public-tools timer-audio tauri-interactive" data-ui="modal" role="dialog" aria-label="Timer sound and music" onKeyDown={event => { if (event.key === 'Escape') close(); }}>
    <header><strong>Timer sound and music</strong><button type="button" onClick={close}>Close</button></header>
    <label>When the timer ends
      <select value={choice.mode} onChange={event => select({ mode: event.target.value as Mode })}>
        <option value="alarm">Play an alarm</option>
        <option value="music">Play music</option>
        <option value="pet">Have a pet call me</option>
        <option value="silent">Stay silent</option>
      </select>
    </label>
    {choice.mode === 'alarm' && <>
      <label>Alarm sound
        <select aria-label="Alarm sound" value={audio.sessionEndSound} onChange={event => updateDesktopAudioSettings({ sessionEndSound: event.target.value as SessionEndSound })}>
          {DESKTOP_AUDIO_SOUND_OPTIONS.map(sound => <option key={sound.value} value={sound.value}>{sound.label}</option>)}
          {audio.sessionEndName && <option value="custom">{audio.sessionEndName}</option>}
        </select>
      </label>
      <label>Upload an alarm sound <input type="file" accept="audio/*,.ogg,.mp3,.wav,.m4a,.flac" onChange={event => {
        void importAudio(Array.from(event.currentTarget.files ?? []), files => saveSessionEndSound(files[0]));
        event.currentTarget.value = '';
      }} /></label>
    </>}
    {choice.mode === 'pet' && <>
      <label>Pet that calls you
        <select value={selectedPet?.id ?? ''} disabled={!pets.enabled || !selectedPet} onChange={event => select({ petId: event.target.value })}>
          {!selectedPet && <option value="">No active pet</option>}
          {pets.pets.map((pet, index) => {
            const duplicates = pets.pets.some(other => other.id !== pet.id && other.kind === pet.kind);
            const number = pets.pets.slice(0, index + 1).filter(other => other.kind === pet.kind).length;
            return <option key={pet.id} value={pet.id}>{getPetKind(pet.kind).label}{duplicates ? ` (${number})` : ''}</option>;
          })}
        </select>
      </label>
      {!pets.enabled || !selectedPet ? <p>An alarm plays when your pets are turned off.</p>
        : !voiceVariants(selectedPet.kind, voiceSlot(selectedPet.kind)).length && <p>This pet uses a chirp until you install a pack with its voice.</p>}
    </>}
    {(choice.mode === 'alarm' || choice.mode === 'pet') && <>
      <label>Timer sound volume <input type="range" min={0} max={1} step={0.05} value={audio.soundVolume}
        onChange={event => updateDesktopAudioSettings({ soundVolume: Number(event.target.value) })} /></label>
      <button type="button" onClick={() => { primeTimerAudio(); void notifyTimer(choice, pets, callPet); }}>Preview {choice.mode === 'pet' ? 'pet call' : 'alarm'}</button>
    </>}
    <fieldset>
      <legend>Music player</legend>
      <label>Add music <input type="file" multiple accept="audio/*,.ogg,.mp3,.wav,.m4a,.flac" onChange={event => {
        void importAudio(Array.from(event.currentTarget.files ?? []), saveBackgroundMusic);
        event.currentTarget.value = '';
      }} /></label>
      {player.musicTracks.length > 0 ? <>
        <label>Track
          <select aria-label="Track" value={trackId} onChange={event => select({ trackId: event.target.value })}>
            {player.musicTracks.map(track => <option key={track.id} value={track.id}>{track.name}</option>)}
          </select>
        </label>
        <label>Music volume <input type="range" min={0} max={1} step={0.05} value={audio.musicVolume}
          onChange={event => updateDesktopAudioSettings({ musicVolume: Number(event.target.value) })} /></label>
        <button type="button" onClick={() => {
          setMessage('');
          if (selectedTrackPlaying) pauseBackgroundMusic();
          else void playBackgroundMusic(trackId).then(played => { if (!played) setMessage('Could not play this track.'); });
        }}>{selectedTrackPlaying ? 'Pause music' : 'Play music'}</button>
      </> : choice.mode === 'music' && <p>Add a track to play music when the timer ends. Until then, the alarm plays.</p>}
    </fieldset>
    {message && <p role="status">{message}</p>}
  </section>;
}
