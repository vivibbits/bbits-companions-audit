import React from 'react';
import { createRoot } from 'react-dom/client';
import { invoke, isTauri } from '@tauri-apps/api/core';
import DeskPetLayer, { type DeskPetLayerProps } from '../components/desk-pet/DeskPetLayer';
import { OrbDial } from '../components/desk-orb/OrbDial';
import { readOrbPosition, writeOrbPosition } from '../lib/desktop/deskOrb';
import { useSkin, DECK_SKINS } from '../components/atelier/skins';
import { countdownAt, createCountdown, remainingSeconds, restoreCountdown, toggleCountdown } from '../companion/src/timer';
import { PublicLibrary, preparePublicAssets } from './library';
import { useCompanionUpdates } from '../companion/src/updates';
import { readDeskPetSettings } from '../lib/desktop/pet/settings';
import { AudioControls, notifyTimer, primeTimerAudio, readTimerAudio } from './timer-audio';

const SIZE = 184;
const FOCUS_PRESETS = [5, 15, 25] as const;
const timerKey = 'lifequest-companion-countdown-v1';

function useOverlayHitAreas() {
  React.useEffect(() => {
    if (!isTauri()) return;
    let captured = false;
    let sent = '';
    const start = (event: PointerEvent) => {
      if (event.button === 0 && event.target instanceof Element && event.target.closest('.tauri-interactive')) captured = true;
    };
    const end = () => { captured = false; };
    const report = () => {
      const areas = captured
        ? [{ left: 0, top: 0, right: innerWidth, bottom: innerHeight }]
        : Array.from(document.querySelectorAll('.tauri-interactive')).flatMap(node => {
          if (!node.getClientRects().length || getComputedStyle(node).visibility === 'hidden') return [];
          const { left, top, right, bottom, width, height } = node.getBoundingClientRect();
          return width > 0 && height > 0 ? [{ left, top, right, bottom }] : [];
        });
      const next = JSON.stringify(areas);
      if (next === sent) return;
      sent = next;
      void invoke('set_hit_areas', { areas }).catch(() => { if (sent === next) sent = ''; });
    };
    window.addEventListener('pointerdown', start, true);
    window.addEventListener('pointerup', end, true);
    window.addEventListener('pointercancel', end, true);
    window.addEventListener('blur', end);
    const poll = window.setInterval(report, 32);
    report();
    return () => {
      clearInterval(poll);
      window.removeEventListener('pointerdown', start, true);
      window.removeEventListener('pointerup', end, true);
      window.removeEventListener('pointercancel', end, true);
      window.removeEventListener('blur', end);
    };
  }, []);
}

function Desktop() {
  const { skin, selectSkin } = useSkin();
  const updates = useCompanionUpdates();
  const [position, setPosition] = React.useState(readOrbPosition);
  const [viewport, setViewport] = React.useState(() => ({ w: innerWidth, h: innerHeight }));
  const [timer, setTimer] = React.useState(() => restoreCountdown(localStorage.getItem(timerKey)));
  const [now, setNow] = React.useState(Date.now);
  const [open, setOpen] = React.useState(false);
  const [companionMenuOpen, setCompanionMenuOpen] = React.useState(false);
  const [orbMenuRequest, setOrbMenuRequest] = React.useState<DeskPetLayerProps['orbMenuRequest']>(null);
  const toolsRef = React.useRef<HTMLFormElement>(null);
  const orbStage = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!companionMenuOpen) return;
    const restoreFocus = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && event.target instanceof Element && event.target.closest('[data-deskpet-menu]')) {
        requestAnimationFrame(() => orbStage.current?.querySelector<HTMLElement>('.deskorb-dial')?.focus({ preventScroll: true }));
      }
    };
    document.addEventListener('keydown', restoreFocus, true);
    return () => document.removeEventListener('keydown', restoreFocus, true);
  }, [companionMenuOpen]);
  const [audio, setAudio] = React.useState(false);
  const [timerPetCall, setTimerPetCall] = React.useState<{ id: string; nonce: number } | null>(null);
  const lastCompleted = React.useRef<number | null>(null);
  const callPet = React.useCallback((id: string) => {
    setTimerPetCall(previous => ({ id, nonce: (previous?.nonce ?? 0) + 1 }));
  }, []);
  const [minutes, setMinutes] = React.useState(timer.minutes);
  const [library, setLibrary] = React.useState(false);
  const drag = React.useRef<{ x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null);
  useOverlayHitAreas();
  React.useEffect(() => {
    if (!open) return;
    const onOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest('.deskorb-dial') || toolsRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  React.useEffect(() => {
    const resize = () => setViewport({ w: innerWidth, h: innerHeight });
    const syncClock = () => setNow(Date.now());
    const ticker = setInterval(syncClock, 200);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', syncClock);
    return () => {
      clearInterval(ticker);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', syncClock);
    };
  }, []);
  const current = countdownAt(timer, now);
  const completedAt = current.phase === 'finished' && timer.phase === 'running' ? timer.deadline : null;
  React.useEffect(() => {
    if (completedAt === null) {
      localStorage.setItem(timerKey, JSON.stringify(timer));
      return;
    }
    if (lastCompleted.current === completedAt) return;
    lastCompleted.current = completedAt;
    const finished = countdownAt(timer, completedAt);
    localStorage.setItem(timerKey, JSON.stringify(finished));
    setTimer(finished);
    void notifyTimer(readTimerAudio(), readDeskPetSettings(), callPet);
  }, [callPet, completedAt, timer]);
  const x = Math.max(SIZE / 2, Math.min(viewport.w - SIZE / 2, viewport.w * position.x));
  const y = Math.max(SIZE / 2, Math.min(viewport.h - SIZE / 2, viewport.h * position.y));
  const toolAnchor = { left: x - SIZE / 2, top: y - SIZE / 2, right: x + SIZE / 2, bottom: y + SIZE / 2 };
  const closeTool = (set: (open: boolean) => void) => {
    set(false);
    requestAnimationFrame(() => orbStage.current?.querySelector<HTMLElement>('.deskorb-dial')?.focus({ preventScroll: true }));
  };
  const remaining = remainingSeconds(current, now);
  const menuAbove = y >= viewport.h / 2;
  const menuSpace = (menuAbove ? y : viewport.h - y) - SIZE / 2 - 8;
  const running = current.phase === 'running';
  const active = running || current.phase === 'paused';
  const activate = () => { setMinutes(timer.minutes); setOpen(value => !value); };

  const showCompanions = () => {
    setOpen(false);
    setOrbMenuRequest(previous => ({
      nonce: (previous?.nonce ?? 0) + 1,
      anchor: { left: x - SIZE / 2, top: y - SIZE / 2, right: x + SIZE / 2, bottom: y + SIZE / 2 },
    }));
  };

  return <>
    <div ref={orbStage} className="deskorb-stage" data-skin={skin.id}>
      <OrbDial
        size={SIZE} centerX={x} centerY={y} questTitle="Focus timer" remainingSeconds={remaining}
        running={running} timerPhase={current.phase} progress={1 - remaining / (timer.minutes * 60)} open={open || companionMenuOpen} dragging={false}
        companionState="resting" onActivate={activate}
        onOpenActions={showCompanions}
        onPointerDown={event => {
          if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
          const element = event.currentTarget;
          drag.current = { x: event.clientX, y: event.clientY, dx: event.clientX - x, dy: event.clientY - y, moved: false };
          element.setPointerCapture(event.pointerId);
          const move = (pointer: PointerEvent) => {
            const state = drag.current;
            if (!state) return;
            if (Math.hypot(pointer.clientX - state.x, pointer.clientY - state.y) >= 5) state.moved = true;
            if (state.moved) setPosition({
              x: Math.max(0, Math.min(1, (pointer.clientX - state.dx) / viewport.w)),
              y: Math.max(0, Math.min(1, (pointer.clientY - state.dy) / viewport.h)),
            });
          };
          const stop = (pointer: PointerEvent) => {
            element.removeEventListener('pointermove', move);
            element.removeEventListener('lostpointercapture', stop);
            element.removeEventListener('pointerup', stop);
            const state = drag.current;
            drag.current = null;
            if (pointer.type === 'pointerup' && state) {
              if (!state.moved) activate();
              else setPosition(value => { writeOrbPosition(value); return value; });
            }
          };
          element.addEventListener('pointermove', move);
          element.addEventListener('pointerup', stop);
          element.addEventListener('lostpointercapture', stop);
        }}
        onToggleTimer={() => {
          const time = Date.now();
          primeTimerAudio();
          setNow(time);
          if (timer.deadline === null || timer.deadline > time) setTimer(value => toggleCountdown(value, time));
        }}
        onResetTimer={() => setTimer(createCountdown(timer.minutes))}
      />
      {updates.showBadge && !open && !companionMenuOpen && !library
        ? <div className="public-update-badge tauri-interactive" data-ui="update-notice"
            style={{ left: Math.max(6, Math.min(viewport.w - 178, x - 88)),
              top: menuAbove ? Math.max(6, y - SIZE / 2 - 38) : Math.min(viewport.h - 34, y + SIZE / 2 + 5) }}>
            <button type="button" onClick={() => setLibrary(true)}>Update available · v{updates.latest}</button>
            <button type="button" aria-label="Dismiss update notice" title="Dismiss" onClick={updates.dismiss}>×</button>
          </div>
        : null}
      {open && <form ref={toolsRef} aria-label="Focus timer options" className="public-tools tauri-interactive" data-ui="modal"
        style={{ left: Math.max(8, Math.min(viewport.w - 228, x - 110)),
          top: menuAbove ? 'auto' : y + SIZE / 2,
          bottom: menuAbove ? viewport.h - y + SIZE / 2 : 'auto',
          maxHeight: Math.max(40, menuSpace) }}
        onSubmit={event => { event.preventDefault(); setTimer(createCountdown(minutes)); setOpen(false); }}>
        <label>Timer length (minutes) <input required type="number" min={1} max={180} value={minutes || ''} onChange={event => setMinutes(Number(event.target.value))} /></label>
        <div className="public-timer-presets" role="group" aria-label="Quick timer lengths">
          {FOCUS_PRESETS.map(length => <button key={length} type="button" aria-pressed={minutes === length}
            onClick={() => setMinutes(length)}>{length} min</button>)}
        </div>
        <button type="submit">{active ? 'Replace timer' : 'Set timer'}</button>
        <button type="button" aria-haspopup="menu" onClick={showCompanions}>Companions</button>
        <label>Appearance <select value={skin.id} onChange={event => selectSkin(event.target.value as typeof skin.id)}>
          {DECK_SKINS.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select></label>
        <button type="button" onClick={() => { setAudio(true); setOpen(false); }}>Timer sound and music</button>
        <button type="button" onClick={() => { setLibrary(true); setOpen(false); }}>Creator packs and updates</button>
      </form>}
    </div>
    <DeskPetLayer orbRect={{ x: x - SIZE / 2, y: y - SIZE / 2, w: SIZE, h: SIZE, open: open || companionMenuOpen }}
      focusRunning={running} timerPetCall={timerPetCall} orbMenuRequest={orbMenuRequest}
      onOrbMenuVisibility={setCompanionMenuOpen}
      onOpenCreatorPacks={() => setLibrary(true)}
      onOpenTimerOptions={() => { setMinutes(timer.minutes); setOpen(true); }} />
    {audio && <AudioControls anchor={toolAnchor} close={() => closeTool(setAudio)} callPet={running ? undefined : callPet} />}
    {library && <PublicLibrary anchor={toolAnchor} close={() => closeTool(setLibrary)} updates={updates} />}
  </>;
}

// Cancel the WebView menu without blocking the pet and item context-menu handlers.
document.addEventListener('contextmenu', event => event.preventDefault(), { capture: true });

const storedSkin = localStorage.getItem('lifequest-skin');
if (!DECK_SKINS.some(skin => skin.id === storedSkin)) {
  localStorage.setItem('lifequest-skin', document.documentElement.dataset.skin ?? DECK_SKINS[0].id);
}
const root = createRoot(document.getElementById('root')!);
void preparePublicAssets().catch(error => console.warn('Could not restore local creator packs', error)).finally(() => root.render(<Desktop />));
