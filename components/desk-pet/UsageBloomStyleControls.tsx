import React from 'react';
import { Ban, Check, Diamond, Flower2, Leaf, Moon, Star } from 'lucide-react';
import { BLOOM_SKINS, BLOOM_SWATCHES, BLOOM_DECOR, BLOOM_DECOR_COLORS, usageBloomStyle, setUsageBloomStyle, type BloomStyle } from '../../lib/desktop/pet/usageBloomAppearance';

const icons = { none: Ban, leaf: Leaf, star: Star, moon: Moon, blossom: Flower2, crystal: Diamond } as const;
const tile = 'relative grid min-h-12 min-w-0 justify-items-center content-center gap-1 rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface)] p-1 text-center text-[11px] leading-tight aria-pressed:border-[var(--sk-accent)] aria-pressed:bg-[var(--sk-surface-raised)]';

export function UsageBloomStyleControls({id}:{id:string}) {
  const [style,set] = React.useState(() => usageBloomStyle(id));
  React.useEffect(() => set(usageBloomStyle(id)), [id]);
  function pick(patch: Partial<BloomStyle>) {
    const next = {...style, ...patch};
    set(next);
    setUsageBloomStyle(id, next);
  }
  return <div data-usage-bloom-appearance className="space-y-2 px-1.5 pb-2">
    <div role="group" aria-label="Usage Bloom skin">
      <p className="mb-1 text-[11px] font-semibold">Finish</p>
      <div className="grid grid-cols-3 gap-1">
        {(Object.keys(BLOOM_SKINS) as (keyof typeof BLOOM_SKINS)[]).map(s => {
          const [shell, faceplate] = BLOOM_SWATCHES[s];
          return <button key={s} type="button" aria-pressed={style.skin === s} className={tile} onClick={() => pick({skin:s})}>
            <span aria-hidden="true" className="h-4 w-7 rounded border border-black/20" style={{background:`linear-gradient(135deg,${shell} 50%,${faceplate} 50%)`}} />
            <span>{BLOOM_SKINS[s]}</span>{style.skin === s && <Check size={10} className="absolute right-0.5 top-0.5" aria-hidden />}
          </button>;
        })}
      </div>
    </div>
    <div role="group" aria-label="Usage Bloom decoration">
      <p className="mb-1 text-[11px] font-semibold">Faceplate badge</p>
      <div className="grid grid-cols-3 gap-1">
        {(Object.keys(BLOOM_DECOR) as (keyof typeof BLOOM_DECOR)[]).map(s => {
          const Icon = icons[s];
          return <button key={s} type="button" aria-pressed={style.decor === s} className={tile} onClick={() => pick({decor:s})}>
            <span aria-hidden="true" className="grid h-6 w-6 place-items-center rounded-full bg-[#29352f]">
              <Icon size={15} color={BLOOM_DECOR_COLORS[s]} fill={s === 'none' ? 'none' : BLOOM_DECOR_COLORS[s]} />
            </span>
            <span>{BLOOM_DECOR[s]}</span>{style.decor === s && <Check size={10} className="absolute right-0.5 top-0.5" aria-hidden />}
          </button>;
        })}
      </div>
    </div>
  </div>;
}
