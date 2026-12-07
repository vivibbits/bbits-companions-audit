import React from 'react';
import {
  getRadioAppearance, previewRadioAppearance, subscribeRadioAppearance, updateRadioAppearance, type RadioFinMotion,
} from '../../lib/desktop/pet/radioAppearance';

const palette = [
  ['Sea glass', '#62dbc5'], ['Amber', '#ffb15e'], ['Berry', '#ee7caa'],
  ['Ice blue', '#81baf6'], ['Soft white', '#ffe8c6'],
] as const;
const motions = [['off','Still'],['shutter','Shutter'],['fan','Fan']] as const;

export function RadioAppearanceControls({ id, hovering, onHovering }: {
  id: string;
  hovering?: boolean;
  onHovering?: (hovering: boolean) => void;
}) {
  const read = React.useCallback(() => getRadioAppearance(id), [id]);
  const look = React.useSyncExternalStore(subscribeRadioAppearance, read, read);
  const motion = (value: RadioFinMotion) => {
    updateRadioAppearance(id, value === 'fan' ? { motion: value, placementOverride: 'hover' } : { motion: value });
    if (value === 'fan') onHovering?.(true);
  };
  const placement = (hover: boolean) => {
    updateRadioAppearance(id, { placementOverride: hover ? 'hover' : 'furniture' });
    onHovering?.(hover);
  };
  return (
    <div className="border-t border-[var(--sk-border)] py-2 text-[11px]" role="group" aria-label="Radio lighting and fins">
      <p className="mb-1 font-semibold text-[var(--sk-ink)]">Lighting &amp; fins</p>
      <div className="flex flex-wrap items-center gap-1" aria-label="Radio glow color">
        {palette.map(([name, color]) => <button key={color} type="button" title={name} aria-label={name}
          aria-pressed={look.color === color}
          onClick={() => updateRadioAppearance(id, { color })}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--sk-border)] aria-pressed:border-[var(--sk-accent)] aria-pressed:ring-1 aria-pressed:ring-[var(--sk-accent)]">
          <span aria-hidden="true" className="h-4 w-4 rounded-full border border-black/20" style={{ backgroundColor: color }} />
        </button>)}
        <label className="flex h-8 items-center gap-1" title="Custom radio glow color">
          <input type="color" className="h-7 w-7 cursor-pointer" aria-label="Custom radio glow color" value={look.color}
            onChange={(event) => updateRadioAppearance(id, { color: event.target.value })} />
        </label>
      </div>
      <label className="mt-1 flex flex-col">
        <span className="flex items-center justify-between"><span>Glow intensity</span><span>{look.glow ? Math.round(look.glow * 100) + '%' : 'Off'}</span></span>
        <input type="range" aria-label="Glow intensity" min={0} max={1} step={0.01} value={look.glow}
          onChange={(event) => updateRadioAppearance(id, { glow: Number(event.target.value) })}
          className="min-h-7 w-full cursor-pointer accent-[var(--sk-accent)]" />
      </label>
      <div className="grid grid-cols-3 gap-1" role="group" aria-label="Fin motion">
        {motions.map(([value, label]) => <button key={value} type="button" aria-pressed={look.motion === value}
          onClick={() => motion(value)}
          className="min-h-8 rounded-md border border-[var(--sk-border)] px-1 hover:bg-[var(--sk-surface-raised)] aria-pressed:border-[var(--sk-accent)] aria-pressed:bg-[var(--sk-surface-raised)] aria-pressed:font-semibold">{label}</button>)}
      </div>
      {onHovering && <div className="mt-2 border-t border-[var(--sk-border)] pt-1.5" role="group" aria-label="Radio placement">
        <p className="font-semibold">Placement</p>
        <div className="mt-1 grid grid-cols-2 gap-1">
          <button type="button" aria-pressed={!hovering} onClick={() => placement(false)}
            className="min-h-8 rounded-md border border-[var(--sk-border)] px-1 aria-pressed:border-[var(--sk-accent)] aria-pressed:font-semibold">On furniture</button>
          <button type="button" aria-pressed={!!hovering} onClick={() => placement(true)}
            className="min-h-8 rounded-md border border-[var(--sk-border)] px-1 aria-pressed:border-[var(--sk-accent)] aria-pressed:font-semibold">Hover anywhere</button>
        </div>
        <p className="mt-1 text-[var(--sk-ink-soft)]">{hovering ? 'Drag the radio up or across the screen and release. Pets won’t knock it down.' : 'Set it on the floor or on furniture wide enough to hold it.'}</p>
      </div>}
      <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
        <button type="button" className="min-h-8 rounded-md border border-[var(--sk-border)] px-2 font-medium"
          onClick={() => previewRadioAppearance(id)}>Preview lights &amp; fins</button>
        <button type="button" className="min-h-7 underline underline-offset-2" onClick={() => updateRadioAppearance(id, null)}>Reset radio look</button>
      </div>
    </div>
  );
}
