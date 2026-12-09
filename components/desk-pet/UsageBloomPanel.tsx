import React from 'react';
import { X } from 'lucide-react';
import type { MenuAvoidRect } from '../../lib/desktop/pet/menuFit';
import { nearestWorkArea, type WorkAreaRect } from '../../lib/desktop/pet/perch';
import { isTauri } from '../../lib/desktop/desktopWindows';
import type { UsageBloomDisplaySource } from '../../lib/desktop/pet/usageBloomProp';

import { BLOOM_PROVIDERS } from '../../lib/desktop/pet/usageBloomView';

const noAreas: readonly WorkAreaRect[] = [];
const margin = 8;
const controlsHeight = 34;
const toolbarButton = 'min-w-0 !min-h-0 rounded-md px-2 py-1 text-xs font-semibold text-[#f6ecd2] hover:bg-[#324738] focus-visible:outline focus-visible:outline-2';

export function fitUsageBloomZoom(anchor: MenuAvoidRect, areas: readonly WorkAreaRect[], viewport: { w: number; h: number }, ratio: number) {
  const centerX = (anchor.left + anchor.right) / 2;
  const centerY = (anchor.top + anchor.bottom) / 2;
  const screen = areas.length ? nearestWorkArea(centerX, centerY, areas) : null;
  const viewportArea = { left: 0, top: 0, right: viewport.w, bottom: viewport.h };
  const intersection = screen ? {
    left: Math.max(0, screen.x), top: Math.max(0, screen.y),
    right: Math.min(viewport.w, screen.x + screen.w), bottom: Math.min(viewport.h, screen.y + screen.h),
  } : viewportArea;
  const area = intersection.right > intersection.left && intersection.bottom > intersection.top ? intersection : viewportArea;
  const w = Math.max(0, Math.floor(Math.min(540, area.right - area.left - margin * 2,
    (area.bottom - area.top - margin * 2 - controlsHeight) * ratio)));
  const h = w / ratio + controlsHeight;
  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));
  const left = Math.round(clamp(centerX - w / 2, area.left + margin, area.right - w - margin));
  const top = Math.round(clamp(centerY - (h + controlsHeight) / 2, area.top + margin, area.bottom - h - margin));
  return { left, top, width: w, height: h, centerX, centerY };
}

/** The same pixels used by the toy's screen texture; no second layout or quota selection. */
export function UsageBloomPanel({ source, onClose, onContextMenu, anchor, workAreas = noAreas }: {
  source: UsageBloomDisplaySource; onClose: () => void; onContextMenu?: React.MouseEventHandler<HTMLElement>;
  anchor: MenuAvoidRect; workAreas?: readonly WorkAreaRect[];
}) {
  const frame = React.useRef<HTMLElement>(null);
  const screen = React.useRef<HTMLCanvasElement>(null);
  const close = React.useRef<HTMLButtonElement>(null);
  const [description, setDescription] = React.useState(() => source.describe());
  const [view, setView] = React.useState(() => source.controls?.read());
  const [choosing, setChoosing] = React.useState(false);
  const planPickerId = React.useId();
  React.useLayoutEffect(() => {
    const canvas = screen.current;
    if (!canvas) return;
    const copy = () => {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.drawImage(source.canvas, 0, 0);
      setDescription(source.describe());
      setView(source.controls?.read());
    };
    copy();
    return source.subscribe(copy);
  }, [source]);
  React.useEffect(() => { close.current?.focus({ preventScroll: true }); }, []);
  React.useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (event.button !== 0 || !frame.current || event.composedPath().includes(frame.current)) return;
      onClose();
    };
    document.addEventListener('pointerdown', dismiss, true);
    return () => document.removeEventListener('pointerdown', dismiss, true);
  }, [onClose]);
  React.useLayoutEffect(() => {
    const target = frame.current;
    if (!target) return;
    const fit = () => {
      const layout = fitUsageBloomZoom(anchor, workAreas, { w: window.innerWidth, h: window.innerHeight }, source.canvas.width / source.canvas.height);
      Object.assign(target.style, { left: layout.left + 'px', top: layout.top + 'px', width: layout.width + 'px' });
      return layout;
    };
    const layout = fit();
    const zoom = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches &&
      typeof target.animate === 'function' &&
      target.animate([
        { transform: 'translate(' + (layout.centerX - layout.left - layout.width / 2) + 'px,' +
          (layout.centerY - layout.top - (layout.height + controlsHeight) / 2) + 'px) scale(' +
          Math.min(1, Math.max(.12, (anchor.right - anchor.left) / Math.max(1, layout.width))) + ')', opacity: .86 },
        { transform: 'none', opacity: 1 },
      ], { duration: 155, easing: 'ease-out' });
    window.addEventListener('resize', fit);
    return () => { window.removeEventListener('resize', fit); if (zoom) zoom.cancel(); };
  }, [anchor, source, workAreas]);
  return <>
    {/* The Windows overlay normally passes through empty space. While zoomed,
        let the first outside click dismiss it, then restore normal pass-through. */}
    {isTauri() && <div aria-hidden="true" data-usage-bloom-dismiss-surface=""
      className="tauri-interactive pointer-events-auto fixed inset-0 z-[11999]" />}
    <section ref={frame} role="dialog" aria-label="Usage Bloom" data-usage-bloom-compact="" data-usage-bloom-screen-zoom=""
    onContextMenu={onContextMenu}
    className="tauri-interactive pointer-events-auto fixed z-[12000] overflow-hidden rounded-[22px] shadow-2xl"
    style={{ '--sk-sheet-solid':'#172719', backgroundColor:'#172719', boxShadow:'0 0 0 1px #617d69, 0 16px 35px #09120c80' } as React.CSSProperties}
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); if (choosing) setChoosing(false); else onClose(); } }}>
    <div className="flex items-center justify-end gap-1" style={{ height: controlsHeight, paddingInline: 6 }}>
      {view && source.controls && <>
        <button type="button" className={toolbarButton} aria-label={view.provider ? 'Next usage view' : 'Switch to individual usage view'}
          onClick={() => source.controls?.next()}>{view.provider ? 'Next view' : 'Individual'}</button>
        {view.provider && <button type="button" className={toolbarButton}
          onClick={() => source.controls?.show(null)}>All plans</button>}
        <button type="button" className={toolbarButton} aria-expanded={choosing} aria-controls={planPickerId}
          onClick={() => setChoosing(v => !v)}>Plans</button>
      </>}
      <button type="button" ref={close} onClick={onClose} aria-label="Close Usage Bloom" title="Close"
        className="grid size-8 place-items-center rounded-lg border-0 bg-transparent text-[#f6ecd2] hover:bg-[#324738] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#f6ecd2]"
        style={{ minHeight:30, minWidth:32 }}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
    {choosing && view && <fieldset id={planPickerId} className="absolute right-1.5 top-[34px] z-10 grid max-h-[calc(100%-42px)] w-36 gap-0.5 overflow-y-auto rounded-xl border border-[#617d69] bg-[#23372a] p-2 text-xs text-[#f6ecd2] shadow-xl">
      <legend className="sr-only">Visible subscription plans</legend>
      {BLOOM_PROVIDERS.map(({ id, label }) => <label key={id} className="flex min-h-6 cursor-pointer items-center gap-2 px-0.5">
        <input type="checkbox" checked={view.visible.includes(id)} disabled={view.visible.length === 1 && view.visible[0] === id}
          onChange={() => source.controls?.toggle(id)} />{label}
      </label>)}
    </fieldset>}
    <canvas ref={screen} width={source.canvas.width} height={source.canvas.height} role="img"
      aria-label={description} data-usage-bloom-screen-copy=""
      className="block w-full select-none"
      style={{ height: 'auto' }}/>
    </section>
  </>;
}
