import React from 'react';
import { Music2, Pause, Play, Settings2, SkipBack, SkipForward, X } from 'lucide-react';
import type { DesktopAudioState } from '../../lib/desktop/desktopAudio';

export function RadioMobilePlayer({ anchorTop, audio, onAction, onAdd, onSettings, onClose }: {
  anchorTop: number;
  audio: DesktopAudioState;
  onAction: (action: 'toggle' | 'prev' | 'next') => void;
  onAdd: () => void;
  onSettings: () => void;
  onClose: () => void;
}) {
  const track = audio.musicTracks.find(candidate => candidate.id === audio.musicCurrentTrackId) ?? audio.musicTracks[0];
  const [vh, setHeight] = React.useState(() => window.innerHeight);
  React.useEffect(() => {
    const resize = () => setHeight(window.innerHeight);
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('resize', resize); window.removeEventListener('keydown', escape); };
  }, [onClose]);
  const lift = anchorTop >= 236 ? Math.min(vh - 178, Math.max(10, vh - anchorTop + 9)) : 10;
  const round = 'grid min-h-11 min-w-11 shrink-0 place-items-center rounded-xl border border-[var(--sk-border)] hover:bg-[var(--sk-surface-raised)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--sk-accent)] disabled:opacity-40';
  return <section role="region" aria-label="Radio player" data-radio-mobile-player=""
    className="deskorb-interactive tauri-interactive pointer-events-auto fixed left-1/2 max-w-[calc(100vw-20px)] -translate-x-1/2 rounded-2xl border border-[var(--sk-border)] bg-[var(--sk-surface)] p-2.5 text-[var(--sk-ink)] shadow-xl"
    style={{ bottom: 'max(calc(env(safe-area-inset-bottom) + 6px), ' + lift + 'px)', width: 336, zIndex: 200010 }}>
    <header className="mb-2 flex min-w-0 items-center gap-2">
      <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--sk-surface-raised)] text-[var(--sk-accent)]"><Music2 size={19} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold text-[var(--sk-ink-soft)]">Signal Bloom Radio</span>
        <span className="block truncate text-sm font-semibold" title={track?.name}>{track?.name ?? 'No music added'}</span>
      </span>
      <button type="button" aria-label="Close radio player" className={round} onClick={onClose}><X size={18} /></button>
    </header>
    <div className="flex justify-between gap-1.5">
      {!track ? <button type="button" onClick={onAdd}
        className="min-h-11 flex-1 rounded-xl border border-[var(--sk-accent)] px-3 text-sm font-semibold text-[var(--sk-ink)]">
        Add music
      </button> : <>
        <button type="button" aria-label="Previous track" onClick={() => onAction('prev')} disabled={audio.musicTracks.length < 2} className={round}><SkipBack size={17} /></button>
        <button type="button" aria-label={audio.musicPlaying ? 'Pause music' : 'Play music'} onClick={() => onAction('toggle')}
          className={round + ' flex-1 border-[var(--sk-accent)] bg-[var(--sk-surface-raised)]'}>
          {audio.musicPlaying ? <Pause size={19} /> : <Play size={19} />}
        </button>
        <button type="button" aria-label="Next track" onClick={() => onAction('next')} disabled={audio.musicTracks.length < 2} className={round}><SkipForward size={17} /></button>
      </>}
      <button type="button" aria-label="Radio settings" onClick={onSettings} className={round}><Settings2 size={18} /></button>
    </div>
  </section>;
}
