import React from 'react';
import { getMonitorWorkAreas } from '../lib/desktop/deskOrb';
import { fitMenuToScreen, fitMovedMenu, type MenuAvoidRect } from '../lib/desktop/pet/menuFit';
import { monitorAt, nearestWorkArea, type WorkAreaRect } from '../lib/desktop/pet/perch';

type XY = { x: number; y: number };
type Move = { left: number; top: number; pointer: XY };
const WIDTH = 350;

export function PublicToolPanel({ title, anchor, close, children }: React.PropsWithChildren<{
  title: string; anchor: MenuAvoidRect; close: () => void;
}>) {
  const [viewport, setViewport] = React.useState(() => ({ w: innerWidth, h: innerHeight }));
  const [areas, setAreas] = React.useState<WorkAreaRect[]>([]);
  const [moved, setMoved] = React.useState<Move | null>(null);
  const body = React.useRef<HTMLDivElement>(null);
  const heading = React.useRef<HTMLButtonElement>(null);
  const drag = React.useRef<{ pointerId: number; dx: number; dy: number } | null>(null);
  const [height, setHeight] = React.useState(620);
  const titleId = React.useId();

  React.useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const bodyEl = body.current;
    const headerEl = heading.current?.parentElement;
    if (!bodyEl || !headerEl) return;
    const content = bodyEl.firstElementChild;
    const measure = () => setHeight((content?.getBoundingClientRect().height ?? bodyEl.scrollHeight) + headerEl.offsetHeight + 2);
    const observer = new ResizeObserver(measure);
    if (content) observer.observe(content);
    observer.observe(headerEl);
    measure();
    return () => observer.disconnect();
  }, []);
  React.useEffect(() => {
    let active = true;
    let pending = false;
    const sync = async () => {
      if (pending) return;
      pending = true;
      try {
        const list = await getMonitorWorkAreas();
        if (active) setAreas(last => JSON.stringify(last) === JSON.stringify(list) ? last : list);
      } finally { pending = false; }
    };
    const resize = () => { setViewport({ w: innerWidth, h: innerHeight }); void sync(); };
    void sync();
    window.addEventListener('resize', resize);
    const poll = window.setInterval(sync, 1000);
    return () => { active = false; window.removeEventListener('resize', resize); clearInterval(poll); };
  }, []);

  const center = { x: (anchor.left + anchor.right) / 2, y: (anchor.top + anchor.bottom) / 2 };
  // Intersect native work areas with the current overlay, which can lag a display change.
  const visible = areas.flatMap(rect => {
    const x = Math.max(0, rect.x), y = Math.max(0, rect.y);
    const w = Math.min(viewport.w, rect.x + rect.w) - x, h = Math.min(viewport.h, rect.y + rect.h) - y;
    return w > 16 && h > 16 ? [{ x, y, w, h }] : [];
  });
  const pointer = moved?.pointer ?? center;
  const screen = visible.length ? monitorAt(pointer.x, pointer.y, visible) ?? nearestWorkArea(pointer.x, pointer.y, visible) : undefined;
  const width = Math.max(1, Math.min(WIDTH, (screen?.w ?? viewport.w) - 16));
  const size = { w: width, h: height };
  const initial = fitMenuToScreen(center, size, visible, viewport, anchor);
  // A full settings panel must remain usable on short screens, even if it overlaps the Orb.
  const placement = moved ? fitMovedMenu(moved, size, visible, viewport, moved.pointer)
    : initial.maxHeight >= Math.min(height, 220) ? initial
    : fitMovedMenu({ left: center.x - width / 2, top: center.y - height / 2 }, size, visible, viewport, center);

  const stopDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.pointerId === event.pointerId) drag.current = null;
  };

  return <section className="public-tools public-floating-tool tauri-interactive" data-ui="desktop-floating-tool" role="dialog"
    aria-labelledby={titleId} style={{ width, ...placement }}
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }}>
    <header>
      <button ref={heading} id={titleId} type="button" className="public-tool-move"
        title="Drag to move. Arrow keys move; Home resets."
        onPointerDown={event => {
          if (event.button !== 0) return;
          const rect = event.currentTarget.closest('section')!.getBoundingClientRect();
          drag.current = { pointerId: event.pointerId, dx: event.clientX - rect.left, dy: event.clientY - rect.top };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          const state = drag.current;
          if (state?.pointerId !== event.pointerId) return;
          setMoved({ left: event.clientX - state.dx, top: event.clientY - state.dy, pointer: { x: event.clientX, y: event.clientY } });
        }}
        onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}
        onKeyDown={event => {
          if (event.key === 'Home') { event.preventDefault(); setMoved(null); return; }
          const steps: Record<string, [number, number]> = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] };
          const step = steps[event.key];
          if (!step) return;
          event.preventDefault();
          const distance = event.shiftKey ? 64 : 16;
          const left = placement.left + step[0] * distance, top = placement.top + step[1] * distance;
          setMoved({ left, top, pointer: { x: left + width / 2, y: top + 16 } });
        }}><span aria-hidden="true" className="public-tool-grip">⠿</span><span>{title}</span></button>
      <button type="button" onClick={close}>Close</button>
    </header>
    <div ref={body} className="public-tool-scroll"><div>{children}</div></div>
  </section>;
}
