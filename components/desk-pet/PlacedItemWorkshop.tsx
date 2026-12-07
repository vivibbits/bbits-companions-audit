import React from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronDown, GripHorizontal, LocateFixed, Minus, Move, PawPrint, Plus, RotateCcw, X } from 'lucide-react';

export interface PlacedItemTransform {
  x: number;
  y: number;
  rotation: number; // Y (turn), in degrees
  rotationX?: number; // X (tilt), in degrees; absent means zero
  rotationZ?: number; // Z (roll), in degrees; absent means zero
  poseX: number;
  poseY: number;
}

export interface PlacedItemBounds { minX: number; maxX: number; minY: number; maxY: number }

export interface PlacedItemWorkshopProps {
  itemLabel: string;
  value: PlacedItemTransform;
  defaults?: PlacedItemTransform;
  bounds?: PlacedItemBounds;
  poseBounds?: PlacedItemBounds;
  previewSrc?: string;
  /** The model preview stays mounted as the draft rotation and screen position change. */
  renderPreview?: (rotation: number, fallbackSrc: string | undefined, rotationX: number, rotationZ: number) => React.ReactNode;
  companionLabel?: string;
  showCompanion?: boolean;
  extraControls?: React.ReactNode;
  /** Optional world preview; changes here must not be persisted. */
  onPreview?: (next: PlacedItemTransform) => void;
  onApply: (next: PlacedItemTransform) => void;
  onCancel: () => void;
}

const POSE_BOUNDS: PlacedItemBounds = { minX: -140, maxX: 140, minY: -140, maxY: 140 };
const FIELD = 'w-full min-w-0 rounded-lg border border-[var(--sk-border,var(--sk-line))] bg-[var(--sk-surface-raised)] px-2 py-1.5 text-xs text-[var(--sk-ink)] outline-none focus-visible:ring-2 focus-visible:ring-current';
const ACTION_CORE = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--sk-border,var(--sk-line))] px-2.5 py-1.5 text-xs font-medium hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40';
const ACTION = ACTION_CORE + ' bg-[var(--sk-surface-raised)]';
const PANEL = 'min-w-0 space-y-3 rounded-xl border border-[var(--sk-border,var(--sk-line))] bg-[var(--sk-surface-raised)] p-3';
const CONTROL = 'flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-[var(--sk-border,var(--sk-line))] bg-[var(--sk-surface)] hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40';

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

type PanelPoint = { x: number; y: number };

function constrainPanel(point: PanelPoint, panel: HTMLElement): PanelPoint {
  const viewport = window.visualViewport;
  const left = viewport?.offsetLeft ?? 0;
  const top = viewport?.offsetTop ?? 0;
  const width = viewport?.width ?? window.innerWidth;
  const height = viewport?.height ?? window.innerHeight;
  const rect = panel.getBoundingClientRect();
  const gap = 8;
  return {
    x: clamp(point.x, left + gap, Math.max(left + gap, left + width - rect.width - gap)),
    y: clamp(point.y, top + gap, Math.max(top + gap, top + height - rect.height - gap)),
  };
}

function bounded(value: PlacedItemTransform, bounds: PlacedItemBounds, poses: PlacedItemBounds): PlacedItemTransform {
  const n = (number: number, min: number, max: number) => clamp(Number.isFinite(number) ? Math.round(number) : 0, min, max);
  return {
    x: n(value.x, bounds.minX, bounds.maxX),
    y: n(value.y, bounds.minY, bounds.maxY),
    rotation: n(value.rotation, -180, 180),
    rotationX: n(value.rotationX ?? 0, -180, 180),
    rotationZ: n(value.rotationZ ?? 0, -180, 180),
    poseX: n(value.poseX, poses.minX, poses.maxX),
    poseY: n(value.poseY, poses.minY, poses.maxY),
  };
}

function suggestedBounds(value: PlacedItemTransform): PlacedItemBounds {
  return {
    minX: Math.min(0, value.x),
    minY: Math.min(0, value.y),
    maxX: Math.max(value.x, typeof window !== 'undefined' ? window.innerWidth : 1280),
    maxY: Math.max(value.y, typeof window !== 'undefined' ? window.innerHeight : 720),
  };
}

function FixedNumber({ label, value, min, max, onChange }: {
  label: string; value: number; min: number; max: number; onChange: (number: number) => void;
}) {
  const [editing, setEditing] = React.useState<string | null>(null);
  return (
    <input
      aria-label={label}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={editing ?? value}
      onChange={event => {
        const raw = event.currentTarget.value;
        setEditing(raw);
        if (raw !== '' && Number.isFinite(Number(raw))) onChange(Number(raw));
      }}
      onBlur={() => setEditing(null)}
      onKeyDown={event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
      className={FIELD}
    />
  );
}

function Nudge({ label, direction, disabled, onClick }: { label: string; direction: 'left' | 'right' | 'up' | 'down'; disabled?: boolean; onClick: () => void }) {
  const Icon = direction === 'left' ? ArrowLeft : direction === 'right' ? ArrowRight : direction === 'up' ? ArrowUp : ArrowDown;
  return <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className={CONTROL}><Icon size={16} aria-hidden="true" /></button>;
}

function Axis({ label, value, min, max, minus, plus, onChange }: {
  label: string; value: number; min: number; max: number;
  minus: { label: string; direction: 'left' | 'up' }; plus: { label: string; direction: 'right' | 'down' };
  onChange: (number: number) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span aria-hidden="true" className="text-xs font-medium">{label}</span>
      <div className="grid grid-cols-[auto_minmax(2.8rem,1fr)_auto] items-center gap-1.5">
        <Nudge {...minus} disabled={value <= min} onClick={() => onChange(value - 5)} />
        <FixedNumber label={label} value={value} min={min} max={max} onChange={onChange} />
        <Nudge {...plus} disabled={value >= max} onClick={() => onChange(value + 5)} />
      </div>
    </div>
  );
}

function RotationAxis({ label, hint, value, onChange, onReset, inputLabel = label,
  decreaseLabel = 'Decrease ' + label + ' by 1 degree', increaseLabel = 'Increase ' + label + ' by 1 degree',
}: {
  label: string; hint: string; value: number; onChange: (number: number) => void; onReset: () => void;
  inputLabel?: string; decreaseLabel?: string; increaseLabel?: string;
}) {
  const hintId = React.useId();
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="text-xs font-medium">{label}</span>
        <span id={hintId} className="text-[11px] opacity-70">{hint}</span>
        <button type="button" aria-label={'Reset ' + label} title={'Reset ' + label}
          className={CONTROL + ' ml-auto'} onClick={onReset}><RotateCcw size={13} aria-hidden="true" /></button>
      </div>
      <div className="grid grid-cols-[auto_minmax(28px,1fr)_auto_4rem] items-center gap-1.5">
        <button type="button" aria-label={decreaseLabel} disabled={value <= -180} className={CONTROL}
          onClick={() => onChange(value - 1)}><Minus size={16} aria-hidden="true" /></button>
        <input aria-label={inputLabel} aria-describedby={hintId} type="range"
          className="min-h-9 w-full cursor-pointer accent-current focus-visible:outline focus-visible:outline-2"
          min={-180} max={180} step={1} value={value} onChange={event => onChange(Number(event.currentTarget.value))} />
        <button type="button" aria-label={increaseLabel} disabled={value >= 180} className={CONTROL}
          onClick={() => onChange(value + 1)}><Plus size={16} aria-hidden="true" /></button>
        <FixedNumber label={inputLabel + ' (degrees)'} value={value} min={-180} max={180} onChange={onChange} />
      </div>
    </div>
  );
}

function ScreenPreview({ itemLabel, previewSrc, renderPreview, transform, bounds, poses, companionLabel }: {
  itemLabel: string; previewSrc?: string; renderPreview?: PlacedItemWorkshopProps['renderPreview'];
  transform: PlacedItemTransform; bounds: PlacedItemBounds;
  poses: PlacedItemBounds; companionLabel?: string;
}) {
  const map = React.useRef<HTMLDivElement>(null);
  const [mapSize, setMapSize] = React.useState({ width: 240, height: 170 });
  React.useEffect(() => {
    const el = map.current;
    if (!el) return;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = el;
      if (width > 0 && height > 0) setMapSize(previous =>
        previous.width === width && previous.height === height ? previous : { width, height });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const boxW = Math.min(154, mapSize.width * 0.6);
  const boxH = Math.min(108, mapSize.height * 0.62);
  const mapInsetX = Math.min(49, 100 * (boxW / 2 + 7) / mapSize.width);
  const mapInsetY = Math.min(49, 100 * (boxH / 2 + 7) / mapSize.height);
  // A padded map is intentionally linear: changing X/Y moves the entire thumbnail,
  // including when its real desktop anchor is against an edge or the taskbar.
  const relative = (number: number, min: number, max: number, inset: number) =>
    inset + (100 - inset * 2) * clamp((number - min) / Math.max(1, max - min), 0, 1);
  const local = (value: number, min: number, max: number) => value / Math.max(1, Math.abs(min), Math.abs(max));
  const modelView = renderPreview?.(transform.rotation, previewSrc, transform.rotationX ?? 0, transform.rotationZ ?? 0);
  return (
    <div className={PANEL}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <h3 className="font-semibold">Preview</h3>
        <span className="opacity-65">Screen position</span>
      </div>
      <div ref={map} className="relative isolate h-[11.5rem] overflow-hidden rounded-lg sm:h-[14rem] border border-[var(--sk-border,var(--sk-line))] bg-[var(--sk-surface)]"
        style={{ backgroundImage: 'linear-gradient(to right, color-mix(in srgb, currentColor 9%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, currentColor 9%, transparent) 1px, transparent 1px)', backgroundSize: '18px 18px' }}
        aria-label={itemLabel + ' position and direction preview'} role="img">
        <div className="pointer-events-none absolute inset-y-0 left-1/2 border-l border-dashed border-current opacity-25" />
        <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-current opacity-25" />
        <div data-testid="placed-item-preview-origin" className="absolute"
          style={{ width: boxW, height: boxH, left: relative(transform.x, bounds.minX, bounds.maxX, mapInsetX) + '%', top: relative(transform.y, bounds.minY, bounds.maxY, mapInsetY) + '%', transform: 'translate(-50%, -50%)' }}>
          <div className="pointer-events-none absolute inset-0" data-testid="placed-item-preview-content">
            {modelView ?? (previewSrc
              ? <img data-testid="placed-item-preview-image" src={previewSrc} alt="" draggable={false} className="absolute inset-0 h-full w-full select-none object-contain" />
              : <LocateFixed className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 opacity-65" size={34} aria-hidden="true" />)}
          </div>
          {companionLabel && <div data-testid="placed-item-pose-marker" title={companionLabel + ' position'}
            className="absolute flex h-6 w-6 items-center justify-center rounded-full border border-current bg-[var(--sk-surface-raised)] shadow-sm"
            style={{ left: 50 + 35 * local(transform.poseX, poses.minX, poses.maxX) + '%', top: 42 + 34 * local(transform.poseY, poses.minY, poses.maxY) + '%', transform: 'translate(-50%, -50%)' }}>
            <PawPrint size={13} aria-hidden="true" />
          </div>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
        <span className="inline-flex items-center gap-1"><ArrowUp data-testid="placed-item-direction" size={14} aria-hidden="true" style={{ transform: 'rotate(' + transform.rotation + 'deg)' }} /> Facing {transform.rotation}°</span>
        {companionLabel && <span className="inline-flex items-center gap-1 opacity-75"><PawPrint size={13} aria-hidden="true" /> {companionLabel} position</span>}
      </div>
    </div>
  );
}

export function PlacedItemWorkshop({
  itemLabel, value, defaults, bounds, poseBounds = POSE_BOUNDS, previewSrc, renderPreview,
  companionLabel = 'Companion', showCompanion = true, extraControls, onPreview, onApply, onCancel,
}: PlacedItemWorkshopProps) {
  const opening = React.useRef(value);
  const limits = bounds ?? suggestedBounds(opening.current);
  const [draft, setDraft] = React.useState(() => bounded(opening.current, limits, poseBounds));
  const [windowPoint, setWindowPoint] = React.useState<PanelPoint | null>(null);
  const headerDrag = React.useRef<{ pointerId: number; x: number; y: number; start: PanelPoint } | null>(null);
  const current = React.useRef(draft);
  const panel = React.useRef<HTMLElement | null>(null);
  const heading = React.useRef<HTMLHeadingElement | null>(null);
  const titleId = React.useId();
  const advancedId = React.useId();
  const [advancedOpen, setAdvancedOpen] = React.useState(false);
  const descriptionId = React.useId();
  const base = defaults ?? { ...opening.current, rotation: 0, rotationX: 0, rotationZ: 0, poseX: 0, poseY: 0 };

  React.useEffect(() => {
    const previous = document.activeElement;
    heading.current?.focus();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);

  React.useEffect(() => {
    const reclamp = () => {
      const el = panel.current;
      if (el) setWindowPoint(pt => pt ? constrainPanel(pt, el) : null);
    };
    window.addEventListener('resize', reclamp);
    window.visualViewport?.addEventListener('resize', reclamp);
    return () => {
      window.removeEventListener('resize', reclamp);
      window.visualViewport?.removeEventListener('resize', reclamp);
    };
  }, []);

  React.useLayoutEffect(() => {
    // Opening the extra controls can increase the height after the panel was dragged.
    const el = panel.current;
    if (el) setWindowPoint(pt => pt ? constrainPanel(pt, el) : null);
  }, [advancedOpen]);

  const beginHeaderDrag = (event: React.PointerEvent<HTMLElement>) => {
    const el = panel.current;
    if (!el || event.button !== 0 || (event.target instanceof Element && event.target.closest('[data-workshop-no-drag]'))) return;
    const rect = el.getBoundingClientRect();
    headerDrag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, start: { x: rect.left, y: rect.top } };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const moveHeaderDrag = (event: React.PointerEvent<HTMLElement>) => {
    const drag = headerDrag.current;
    const el = panel.current;
    if (!drag || !el || drag.pointerId !== event.pointerId) return;
    setWindowPoint(constrainPanel({ x: drag.start.x + event.clientX - drag.x, y: drag.start.y + event.clientY - drag.y }, el));
  };

  const stopHeaderDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerId !== headerDrag.current?.pointerId) return;
    headerDrag.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const nudgeWindow = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const el = panel.current;
    if (!el) return;
    if (event.key === 'Home') {
      event.preventDefault();
      setWindowPoint(null);
      return;
    }
    const directions: Record<string, readonly [number, number]> = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    };
    const delta = directions[event.key];
    if (!delta) return;
    event.preventDefault();
    const amount = event.shiftKey ? 40 : 12;
    const rect = el.getBoundingClientRect();
    setWindowPoint(pt => constrainPanel({
      x: (pt?.x ?? rect.left) + delta[0] * amount,
      y: (pt?.y ?? rect.top) + delta[1] * amount,
    }, el));
  };

  const update = (patch: Partial<PlacedItemTransform>) => {
    const next = bounded({ ...current.current, ...patch }, limits, poseBounds);
    current.current = next;
    setDraft(next);
    onPreview?.(next);
  };
  const cancel = () => { onPreview?.(opening.current); onCancel(); };
  const keepFocus = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      cancel();
    }
    if (event.key !== 'Tab') return;
    const controls = Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [href]') ?? []);
    if (!controls.length) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === heading.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div style={{ zIndex: 12000 }} className="deskorb-interactive tauri-interactive pointer-events-auto fixed inset-0 grid place-items-center bg-black/30 p-2.5">
      <section role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} ref={panel} onKeyDownCapture={keepFocus}
        style={windowPoint ? { position: 'fixed', left: windowPoint.x, top: windowPoint.y, width: 'min(750px, calc(100vw - 20px))' } : undefined}
        className="flex max-h-[calc(100dvh-1.25rem)] w-full max-w-[750px] min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--sk-border,var(--sk-line))] bg-[var(--sk-surface)] text-[var(--sk-ink)] shadow-2xl">
        <header data-workshop-drag-handle="true" onPointerDown={beginHeaderDrag} onPointerMove={moveHeaderDrag} onPointerUp={stopHeaderDrag}
          onPointerCancel={stopHeaderDrag} onLostPointerCapture={stopHeaderDrag}
          className="flex cursor-grab touch-none select-none items-start justify-between gap-2 border-b border-[var(--sk-border,var(--sk-line))] px-4 py-3 active:cursor-grabbing sm:px-5">
          <div className="min-w-0">
            <h2 id={titleId} tabIndex={-1} ref={heading} className="text-base font-semibold outline-none">{itemLabel} Workshop</h2>
            <p id={descriptionId} className="mt-0.5 text-xs opacity-75">Adjust this copy. Apply saves your changes.</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button type="button" aria-label="Move workshop window" title="Drag to move. Use arrow keys to nudge, Home to center."
              className={CONTROL + ' cursor-grab gap-1 px-1.5 active:cursor-grabbing'} onKeyDown={nudgeWindow}>
              <GripHorizontal size={17} aria-hidden="true" /><span className="hidden text-[11px] sm:inline">Drag to move</span>
            </button>
            <button type="button" aria-label="Close workshop" data-workshop-no-drag onClick={cancel} className={CONTROL}><X size={18} aria-hidden="true" /></button>
          </div>
        </header>

        <div className="grid min-h-0 gap-3 overflow-y-auto overscroll-contain p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:px-5">
          <div className="min-w-0 self-start sm:sticky sm:top-0">
            <ScreenPreview itemLabel={itemLabel} previewSrc={previewSrc} renderPreview={renderPreview} transform={draft} bounds={limits} poses={poseBounds} companionLabel={showCompanion ? companionLabel : undefined} />
          </div>
          <div className="space-y-3">
            <div className={PANEL} role="group" aria-label="Item position and rotation">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Move size={15} aria-hidden="true" /> Item on screen</h3>
                <button type="button" className={ACTION} onClick={() => update({ x: base.x, y: base.y, rotation: base.rotation, rotationX: base.rotationX, rotationZ: base.rotationZ })}><RotateCcw size={13} aria-hidden="true" /> Reset item</button>
              </div>
              <div className="grid gap-2 min-[390px]:grid-cols-2">
                <Axis label="Screen X (px)" value={draft.x} min={limits.minX} max={limits.maxX} onChange={x => update({ x })} minus={{ label: 'Move item left 5 pixels', direction: 'left' }} plus={{ label: 'Move item right 5 pixels', direction: 'right' }} />
                <Axis label="Screen Y (px)" value={draft.y} min={limits.minY} max={limits.maxY} onChange={y => update({ y })} minus={{ label: 'Move item up 5 pixels', direction: 'up' }} plus={{ label: 'Move item down 5 pixels', direction: 'down' }} />
              </div>
              <RotationAxis label="Turn (Y)" hint="Turns left or right on the desk." value={draft.rotation}
                inputLabel="Facing angle" decreaseLabel="Turn left 1 degree" increaseLabel="Turn right 1 degree"
                onChange={rotation => update({ rotation })} onReset={() => update({ rotation: base.rotation })} />
              <button type="button" aria-expanded={advancedOpen} aria-controls={advancedId}
                className={ACTION + ' w-full justify-between text-left'}
                onClick={() => setAdvancedOpen(open => !open)}>
                Advanced rotation <ChevronDown className={advancedOpen ? 'rotate-180' : ''} size={15} aria-hidden="true" />
              </button>
              <div id={advancedId} hidden={!advancedOpen}>
                {advancedOpen && <div className="space-y-3 border-t border-[var(--sk-border,var(--sk-line))] pt-3">
                  <RotationAxis label="Tilt (X)" hint="Tips forward or back." value={draft.rotationX ?? 0}
                    onChange={rotationX => update({ rotationX })} onReset={() => update({ rotationX: base.rotationX ?? 0 })} />
                  <RotationAxis label="Roll (Z)" hint="Leans to either side." value={draft.rotationZ ?? 0}
                    onChange={rotationZ => update({ rotationZ })} onReset={() => update({ rotationZ: base.rotationZ ?? 0 })} />
                </div>}
              </div>
            </div>

            {extraControls}
            {showCompanion && (
              <div className={PANEL} role="group" aria-label="Companion position on item">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold"><PawPrint size={15} aria-hidden="true" /> Companion on item</h3>
                  <button type="button" className={ACTION} onClick={() => update({ poseX: base.poseX, poseY: base.poseY })}><RotateCcw size={13} aria-hidden="true" /> Reset companion</button>
                </div>
                <p className="text-xs opacity-75">Shift where the companion rests without moving the item.</p>
                <div className="grid gap-2 min-[390px]:grid-cols-2">
                  <Axis label="Companion X offset (px)" value={draft.poseX} min={poseBounds.minX} max={poseBounds.maxX} onChange={poseX => update({ poseX })} minus={{ label: 'Move companion left 5 pixels', direction: 'left' }} plus={{ label: 'Move companion right 5 pixels', direction: 'right' }} />
                  <Axis label="Companion Y offset (px)" value={draft.poseY} min={poseBounds.minY} max={poseBounds.maxY} onChange={poseY => update({ poseY })} minus={{ label: 'Move companion up 5 pixels', direction: 'up' }} plus={{ label: 'Move companion down 5 pixels', direction: 'down' }} />
                </div>
              </div>
            )}
          </div>
        </div>

        <footer className="flex justify-end gap-2 border-t border-[var(--sk-border,var(--sk-line))] px-4 py-3 sm:px-5">
          <button type="button" className={ACTION} onClick={cancel}>Cancel</button>
          <button type="button" className={ACTION_CORE + ' border-current bg-[var(--sk-accent)] font-semibold text-[var(--sk-on-accent)]'} onClick={() => onApply(current.current)}><Check size={15} aria-hidden="true" /> Apply</button>
        </footer>
      </section>
    </div>, document.getElementById('bbits-runtime') ?? document.body
  );
}

export default PlacedItemWorkshop;
