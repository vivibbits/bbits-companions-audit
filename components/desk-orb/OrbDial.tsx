import { TimerThemeFx } from "../atelier/simple/TimerThemeFx";
import { useFocusBlock } from "../atelier/simple/useFocusBlock";
import React from "react";
import { Maximize2, Pause, Play, RotateCcw } from "lucide-react";
import { juice } from "../../lib/game/juice";
import { formatClock } from "../../lib/desktop/orbClock";
import type { DeskOrbActions } from "./orbTypes";

/**
 * The orb itself: a printed kraft tag showing the live focus session, with the
 * companion perched on its rim and the session controls on its face.
 *
 * The controls have to live here rather than in a panel — a focus widget whose
 * timer can only be started somewhere else is not a focus widget. They stop
 * pointer events from reaching the dial so pressing play never starts a drag or
 * toggles the fan.
 *
 * READING ORDER ON THE FACE: the time leads, the variety name sits under it,
 * then the controls, and the run state is STRUCK at the bottom as a stamp. The
 * state deliberately does not sit above the clock as a small label: a caption
 * over a big number is the arrangement every dashboard ships, and this face is
 * a printed tag, not a metric tile.
 */

/** Sprite sheets already shipped for the companion; one file per state. */
const COMPANION_SPRITES = {
  resting: "/game/vivi_chibi_animations/idle.webp",
  focused: "/game/vivi_chibi_animations/idle2.webp",
  celebrate: "/game/vivi_chibi_animations/celebrate.webp",
  wave: "/game/vivi_chibi_animations/wave.webp",
} as const;

export type OrbCompanionState = keyof typeof COMPANION_SPRITES;

export interface OrbDialProps {
  /** Diameter in px. */
  size: number;
  centerX: number;
  centerY: number;
  questTitle: string;
  remainingSeconds: number;
  running: boolean;
  /** Public countdown state; private focus blocks keep their existing presentation. */
  timerPhase?: 'ready' | 'running' | 'paused' | 'finished';
  /** 0..1 of the session elapsed. */
  progress: number;
  open: boolean;
  dragging: boolean;
  /** A readable file is being dragged over the orb right now. */
  fileDropReady?: boolean;
  companionState: OrbCompanionState;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  onActivate: () => void;
  onOpenActions: () => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  /**
   * Opens the Deck. Optional because the orb also renders in the browser
   * preview, where there is no second OS window to open. The signature is
   * borrowed from the actions bag so the two never drift apart.
   */
  onOpenDeck?: DeskOrbActions["onOpenDeck"];
  /** Starts another block of the same length once this one has run out. */
  onContinueTimer?: DeskOrbActions["onContinueTimer"];
  /** Length of one block, for labelling the continue action. */
  sessionMinutes?: number;
  /** Focused step identity and status for direct dial completion. */
  focusStepId?: string | null;
  isFocusStepDone?: boolean;
  /** Toggles completion for a step by ID (or the focused step). */
  onToggleStep?: DeskOrbActions["onToggleStep"];
  /** Optional completion callback pre-bound to the focused step. */
  onToggleFocusedStep?: () => void;
}

export const ORB_RING_STROKE = 6;
/** Companion height as a fraction of the dial. Sized to clear the ring. */
const COMPANION_SCALE = 0.44;

export function OrbDial({
  size,
  centerX,
  centerY,
  questTitle,
  remainingSeconds,
  running,
  timerPhase,
  progress,
  open,
  dragging,
  fileDropReady = false,
  companionState,
  onPointerDown,
  onActivate,
  onOpenActions,
  onToggleTimer,
  onResetTimer,
  onOpenDeck,
  onContinueTimer,
  sessionMinutes,
  focusStepId,
  isFocusStepDone,
  onToggleStep,
  onToggleFocusedStep,
}: OrbDialProps) {
  /** The block has run out: the clock is spent, not paused. */
  const finished = remainingSeconds <= 0;
  const actionLabel = timerPhase === "finished" ? "Start again" : running ? "Pause" : timerPhase === "paused" ? "Resume" : "Start";
  const stateLabel = timerPhase === "ready" ? "Ready" : finished ? "Done" : running ? "Focus" : "Paused";
  const canContinue = finished && Boolean(onContinueTimer);
  const continueLabel = sessionMinutes ? `+${sessionMinutes} min` : "More";
  const hasUnfinishedFocusStep = Boolean(
    finished &&
      focusStepId &&
      !isFocusStepDone &&
      (onToggleFocusedStep || onToggleStep),
  );
  const clockText = formatClock(remainingSeconds);
  const clockFontSize =
    clockText.length >= 7
      ? size * 0.125
      : clockText.length >= 6
        ? size * 0.15
        : size * 0.185;
  const faceGradient = React.useId();
  const radius = 76;
  const circumference = 2 * Math.PI * radius;
  // Fresh block after "+ min": ring refills (see useFocusBlock). progress = elapsed fraction of the session.
  const p0 = Math.min(0.999, Math.max(0, progress));
  const block = useFocusBlock(remainingSeconds, remainingSeconds / Math.max(0.001, 1 - p0));
  const blockProgress = block.percent / 100;
  const swept = circumference * Math.min(1, Math.max(0, blockProgress));

  /** Keeps a face control from reaching the dial's drag/expand handling. */
  const swallow = (event: React.PointerEvent | React.MouseEvent) => event.stopPropagation();

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Focus orb — ${
        finished
          ? `that block is done on ${questTitle}`
          : `${formatClock(remainingSeconds)} left on ${questTitle}`
      }. ${open ? "Hide" : "Show"} actions.`}
      aria-expanded={open}
      onPointerDown={onPointerDown}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onOpenActions();
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
          event.preventDefault();
          onOpenActions();
        } else if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onActivate();
        }
      }}
      className={`deskorb-dial deskorb-interactive tauri-interactive${dragging ? " is-dragging" : ""}${fileDropReady ? " is-drop-ready" : ""}`}
      style={{
        width: size,
        height: size,
        left: centerX - size / 2,
        top: centerY - size / 2,
      }}
    >
      <svg className="deskorb-ring" viewBox="0 0 200 200" width={size} height={size} aria-hidden="true">
        <defs>
          <linearGradient id={faceGradient} x1="0%" y1="100%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--sk-surface-raised)" />
            <stop offset="100%" stopColor="var(--sk-surface)" />
          </linearGradient>
        </defs>
        <circle className="deskorb-ring-shell" cx={100} cy={100} r={86} strokeWidth={3} fill={`url(#${faceGradient})`} />
        <circle
          className="deskorb-ring-track"
          cx={100}
          cy={100}
          r={radius}
          strokeWidth={ORB_RING_STROKE}
        />
        <circle
          className={`deskorb-ring-value${running ? "" : " is-idle"}`}
          cx={100}
          cy={100}
          r={radius}
          strokeWidth={ORB_RING_STROKE}
          strokeDasharray={circumference}
          strokeDashoffset={circumference - swept}
        />
        <circle className="deskorb-pop-marker" cx={100} cy={14} r={5} />
      </svg>
      <TimerThemeFx percent={block.percent} live={running} face={46} className="tfx-orb" />

      {/* The chibi Vivi mockup that used to perch on the rim was removed on request;
          the real companion (Little Vivi) now lives on the desktop pet layer. */}

      <div className="deskorb-inner-disk">
        <span className="deskorb-aaa-sheen" aria-hidden="true" />
        {timerPhase && <span className="deskorb-time-sr" role="status">{stateLabel === "Done" ? "Focus session complete" : stateLabel}</span>}
        {/* Explicit width inside an inner circular clip bounds the text, controls
            and state stamp strictly inside the inner keyline ring so digits never
            overflow into or overlap the graduated outer ring. */}
        <div className="deskorb-face" style={{ width: size * 0.65 }}>
          <span className="deskorb-time-sr">{clockText}</span>
          <span className="deskorb-time" aria-hidden="true" style={{ fontSize: clockFontSize }}>
            {clockText.split("").map((ch, idx) => (
              <span
                key={idx}
                className={ch === ":" ? "deskorb-time-colon" : "deskorb-time-digit"}
              >
                {ch}
              </span>
            ))}
          </span>
          <span className="deskorb-quest" title={questTitle} aria-label={questTitle}>
            {questTitle}
          </span>

          <div className="deskorb-controls">
            {/* A spent block offers the next one, not a rewind. Reset stays, but
                it stops being the only door out of a finished timer. */}
            {canContinue ? (
              <button
                type="button"
                onPointerDown={swallow}
                onClick={(event) => {
                  swallow(event);
                  juice.press(event.currentTarget);
                  onContinueTimer?.();
                }}
                aria-label={
                  sessionMinutes
                    ? `Keep going for another ${sessionMinutes} minutes`
                    : "Keep going for another session"
                }
                title="Keep going"
                className="deskorb-control is-continue"
              >
                {continueLabel}
              </button>
            ) : (
              <button
                type="button"
                onPointerDown={swallow}
                onClick={(event) => {
                  swallow(event);
                  juice.press(event.currentTarget);
                  onToggleTimer();
                }}
                aria-label={timerPhase === "finished" ? "Start another session" : timerPhase === "paused" ? "Resume the session" : running ? "Pause the session" : "Start the session"}
                title={actionLabel}
                className={`deskorb-control is-primary${timerPhase ? " public-timer-primary" : ""}`}
              >
                {timerPhase ? actionLabel : running ? <Pause size={13} strokeWidth={2.2} /> : <Play size={13} strokeWidth={2.2} />}
              </button>
            )}
            <button
              type="button"
              onPointerDown={swallow}
              onClick={(event) => {
                swallow(event);
                juice.press(event.currentTarget);
                onResetTimer();
              }}
              aria-label="Reset the session"
              title="Reset"
              className="deskorb-control"
            >
              <RotateCcw size={12} strokeWidth={2.2} />
            </button>
            {/* The Deck is the full workspace in its own OS window. Reaching it
                used to mean opening the fan and hunting a panel footer; from the
                dial it is one press, which is what a desk object should offer. */}
            {onOpenDeck ? (
              <button
                type="button"
                onPointerDown={swallow}
                onClick={(event) => {
                  swallow(event);
                  juice.press(event.currentTarget);
                  void onOpenDeck();
                }}
                aria-label="Open the Command Deck"
                title="Open Command Deck"
                className="deskorb-control"
              >
                <Maximize2 size={12} strokeWidth={2.2} />
              </button>
            ) : null}
          </div>

          {/* Struck, not typeset — the run state is a stamp on the tag. */}
          {fileDropReady ? (
            <span className="deskorb-label is-live">Drop .md</span>
          ) : hasUnfinishedFocusStep ? (
            <button
              type="button"
              onPointerDown={swallow}
              onClick={(event) => {
                swallow(event);
                juice.press(event.currentTarget);
                if (onToggleFocusedStep) {
                  onToggleFocusedStep();
                } else if (focusStepId && onToggleStep) {
                  onToggleStep(focusStepId);
                }
              }}
              aria-label={
                questTitle
                  ? `Mark "${questTitle}" done`
                  : "Mark current objective done"
              }
              title="Mark done"
              className="deskorb-label is-done is-interactive"
            >
              Done
            </button>
          ) : (
            <span
              className={`deskorb-label${running ? " is-live" : ""}${finished ? " is-done" : ""}`}
            >
              {stateLabel}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export default OrbDial;
