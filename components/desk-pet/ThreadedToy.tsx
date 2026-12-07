import React from 'react';
import { stepToyThread, type ThreadPoint, type ToyThread } from '../../lib/desktop/pet/toyThread';
import { fallbackThreadArt, loadToyThreadArt, toyThreadStyle } from '../../lib/desktop/pet/toyThreadArt';
import type { ToyKind, ToyOutput } from '../../lib/desktop/pet/toys';

export interface ThreadedToyHandle {
  paint(output: ToyOutput, elapsed: number, floor: number): ThreadPoint | undefined;
}

type ThreadStyle = NonNullable<ReturnType<typeof toyThreadStyle>>;
export const ThreadedToy = React.forwardRef<ThreadedToyHandle, {
  style: ThreadStyle;
  kind: ToyKind;
  itemId: string | null;
}>(({ style, kind, itemId }, ref) => {
  const [loaded, setLoaded] = React.useState<{ style: ThreadStyle; art: Awaited<ReturnType<typeof loadToyThreadArt>> }>();
  const art = loaded?.style === style ? loaded.art : fallbackThreadArt(style);
  const rope = React.useRef<ToyThread | null>(null);
  const body = React.useRef<SVGGElement>(null);
  const shadow = React.useRef<SVGPathElement>(null);
  const cord = React.useRef<SVGPathElement>(null);
  const lure = React.useRef<SVGGElement>(null);
  React.useEffect(() => {
    let alive = true;
    void loadToyThreadArt(style, itemId).then(result => {
      if (alive) setLoaded({ style, art: result });
    });
    return () => { alive = false; };
  }, [style, itemId]);
  React.useLayoutEffect(() => { rope.current = null; }, [style, art.model]);
  React.useImperativeHandle(ref, () => ({
    paint(output, elapsed, floor) {
      if (output.hidden || output.kind !== kind || output.itemId !== itemId) {
        rope.current = null;
        return;
      }
      const feather = kind === 'feather';
      const width = output.w;
      const x = feather ? output.x : output.renderX + width / 2;
      const y = feather ? output.y - (output.surfaceKind === 'ground' ? width * .1 : 0) : output.renderY + width / 2;
      const facing = output.facing;
      const angleDeg = feather ? output.angleDeg : output.angleDeg * facing;
      const angle = angleDeg * Math.PI / 180;
      const pin = {
        x: x + facing * width * (art.pin[0] * Math.cos(angle) - art.pin[1] * Math.sin(angle)),
        y: y + width * (art.pin[0] * Math.sin(angle) + art.pin[1] * Math.cos(angle)),
      };
      const cap = feather ? Math.max(pin.y, floor - width * .17) : floor - 1;
      rope.current = stepToyThread(rope.current, pin, art.cord * width, Math.min(.05, elapsed), cap);
      const points = rope.current.nodes;
      const last = points[points.length - 1];
      const previous = points[points.length - 2];
      const localX = (value: number) => (value - output.renderX) * 100 / width;
      const localY = (value: number) => (value - output.renderY) * 100 / width;
      const position = (point: ThreadPoint) => `${localX(point.x).toFixed(2)} ${localY(point.y).toFixed(2)}`;
      let path = `M ${position(pin)}`;
      for (let i = 1; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        path += ` Q ${position(a)} ${position({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })}`;
      }
      path += ` L ${position(last)}`;
      shadow.current?.setAttribute('d', path);
      cord.current?.setAttribute('d', path);
      body.current?.setAttribute('transform', `translate(${position({ x, y })}) scale(${facing} 1) rotate(${angleDeg})`);
      const swing = Math.atan2(previous.x - last.x, last.y - previous.y) * 180 / Math.PI;
      lure.current?.setAttribute('transform', `translate(${position(last)}) rotate(${swing})`);
      if (feather) return { x: last.x, y: last.y + width * .09 };
    },
  }), [art, itemId, kind]);

  const feather = kind === 'feather';
  const sprite = (part: NonNullable<typeof art.body>) => (
    <image href={part.src} x={-100 * part.size * part.pivot[0]} y={-100 * part.size * part.pivot[1]}
      width={100 * part.size} height={100 * part.size} />
  );
  return (
    <svg aria-hidden="true" data-toy-thread={style} data-thread-art={art.model ? 'model' : 'fallback'}
      className="pointer-events-none absolute inset-0 h-full w-full select-none" viewBox="0 0 100 100" style={{ overflow: 'visible' }}>
      <path ref={shadow} fill="none" stroke="#6e4654" strokeOpacity=".55" strokeWidth={feather ? 1.9 : 4.6} strokeLinecap="round" />
      <path ref={cord} data-toy-cord="" fill="none" stroke={art.color} strokeWidth={feather ? 1 : 2.8} strokeLinecap="round" />
      <g ref={body} data-toy-body="" transform="translate(50 50)">
        {art.body ? sprite(art.body) : <>
          <path d={`M -4 7 L ${art.pin[0] * 100} ${art.pin[1] * 100}`} fill="none" stroke="#704c38" strokeWidth="4.5" strokeLinecap="round" />
          <path d={`M -4 7 L ${art.pin[0] * 100} ${art.pin[1] * 100}`} fill="none" stroke="#dcad78" strokeWidth="2.7" strokeLinecap="round" />
          <path d="M -5 8 L 3 -5" fill="none" stroke="#b77383" strokeWidth="6.4" strokeLinecap="round" />
        </>}
      </g>
      {art.lure ? <g ref={lure} transform="translate(50 50)" data-toy-lure="">{sprite(art.lure)}</g> : null}
    </svg>
  );
});
ThreadedToy.displayName = 'ThreadedToy';
