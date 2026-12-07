import React from 'react';
import { importBladeSticker } from '../../lib/desktop/pet/radioBladeImage';
import { getRadioAppearance, previewRadioAppearance, subscribeRadioAppearance, updateRadioAppearance,
  type RadioAppearance, type RadioBladePattern } from '../../lib/desktop/pet/radioAppearance';

const paint = [['Sea glass','#548f8e'],['Ivory','#ead6aa'],['Rose','#d67c94'],['Night blue','#314267']] as const;
const patterns: readonly (readonly [RadioBladePattern | undefined, string])[] = [
  [undefined,'None'], ['stripes','Stripes'], ['stars','Stars'], ['petals','Petals'],
];
const button = 'min-h-9 rounded-lg border border-[var(--sk-border)] px-2 py-1 text-xs hover:bg-[var(--sk-surface-raised)] aria-pressed:border-[var(--sk-accent)] aria-pressed:font-semibold';

export function RadioBladeControls({ id }: { id: string }) {
  const read = React.useCallback(() => getRadioAppearance(id), [id]);
  const look = React.useSyncExternalStore(subscribeRadioAppearance, read, read);
  const [reading, setReading] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const job = React.useRef(0);
  React.useEffect(() => () => { job.current++; }, [id]);

  function change(patch: Partial<RadioAppearance>, notice = '') {
    const stored = updateRadioAppearance(id, patch);
    previewRadioAppearance(id);
    setMessage(stored ? notice : 'Couldn’t save this look. Local appearance storage is full or unavailable.');
  }
  async function importSticker(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    const generation = ++job.current;
    setMessage(''); setReading(true);
    try {
      const bladeSticker = await importBladeSticker(file);
      if (generation === job.current) change({ bladeSticker }, 'Sticker applied to all five blades.');
    } catch (e) {
      if (generation === job.current) setMessage(e instanceof Error && e.message ? e.message : 'That image could not be read.');
    } finally { if (generation === job.current) setReading(false); }
  }

  return <div role="group" aria-label="Radio blade finish" className="space-y-2 rounded-xl border border-[var(--sk-border)] bg-[var(--sk-surface)] p-3">
    <div>
      <h3 className="text-sm font-semibold">Blade finish</h3>
      <p className="text-xs opacity-75">Paint, a decal, and a tiny image go on all five blades. Changes save immediately on this device.</p>
    </div>
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Blade paint">
      {paint.map(([name, color]) => <button key={color} type="button" className={button + ' w-9 px-1'}
        aria-label={`Paint blades ${name.toLowerCase()}`} aria-pressed={look.bladePaint === color}
        title={name} onClick={() => change({ bladePaint: color })}>
        <span className="mx-auto block h-4 w-4 rounded-full border border-black/20" style={{ background: color }} />
      </button>)}
      <label className="flex min-h-9 items-center gap-1 rounded-lg border border-[var(--sk-border)] px-1.5 text-xs">
        Custom <input type="color" className="h-7 w-7 cursor-pointer" aria-label="Custom blade paint color"
          value={look.bladePaint ?? '#548f8e'} onChange={e => change({ bladePaint: e.target.value })} />
      </label>
    </div>
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Blade decal">
      {patterns.map(([value,label]) => <button key={label} type="button" className={button}
        aria-pressed={look.bladePattern === value} onClick={() => change({ bladePattern: value })}>{label}</button>)}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      {look.bladeSticker && <img src={look.bladeSticker} alt="Current blade sticker" className="h-9 w-9 rounded border border-[var(--sk-border)] object-contain" />}
      <label className={button + ' inline-flex cursor-pointer items-center'}>
        <input type="file" className="sr-only" aria-label="Choose blade sticker image"
          accept="image/png,image/jpeg,image/webp" disabled={reading} onChange={importSticker} />
        {reading ? 'Reading photo…' : look.bladeSticker ? 'Change image…' : 'Add image…'}
      </label>
      {look.bladeSticker && <button type="button" className={button} onClick={() => change({ bladeSticker: undefined }, 'Sticker removed.')}>Remove image</button>}
    </div>
    <p className="text-xs opacity-75">PNG, JPG or WebP, up to 4 MB. The image stays on this device and is not uploaded.</p>
    <div className="flex flex-wrap gap-1.5">
      <button type="button" className={button} onClick={() => previewRadioAppearance(id, 'fan')}>Preview on moving blades</button>
      <button type="button" className={button}
        onClick={() => change({ bladePaint: undefined, bladePattern: undefined, bladeSticker: undefined }, 'Original blades restored.')}>Restore original blades</button>
    </div>
    {message && <p role="status" className="text-xs">{message}</p>}
  </div>;
}
