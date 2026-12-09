import React from 'react';
import { ChevronRight } from 'lucide-react';
import { CompanionMenuArt } from './CompanionMenuArt';

export type PlacedItemRow = {
  key: string; name: string; detail: string; thumbnail?: string;
  edit?: () => void; stow: () => void; stowLabel?: string;
};

export function PlacedItemsMenu({rows, openInventory, clearAll}: {rows: PlacedItemRow[]; openInventory: () => void; clearAll?: () => void}) {
  const names = new Map<string,number>();
  const totals = new Map<string,number>();
  for (const row of rows) totals.set(row.name, (totals.get(row.name) ?? 0) + 1);
  const [notice,setNotice] = React.useState('');
  const stage = React.useRef<HTMLDivElement>(null);
  const [confirmClear, setConfirmClear] = React.useState(false);
  return <div ref={stage} data-placed-items-menu className="space-y-2 px-1 py-1">
    <p className="px-1 text-[11px] text-[var(--sk-ink-soft)]">{rows.length ? 'Edit or put away items without finding them on screen.' : 'Nothing is placed yet.'}</p>
    {rows.length && clearAll ? <div className="rounded-lg border border-[var(--sk-border)] px-2 py-1">
      {!confirmClear ? <button type="button" className="min-h-9 rounded-md px-2 text-left font-semibold hover:bg-[var(--sk-surface)]" data-clear-all-trigger onClick={() => setConfirmClear(true)}>Clear all items</button>
        : <>
          <p className="px-2 text-xs">Put away all furniture, beds, food and toys? Your pets and focus timer stay.</p>
          <div className="flex flex-wrap gap-1">
            <button type="button" className="min-h-9 rounded-md px-2 text-left font-semibold hover:bg-[var(--sk-surface)]" onClick={() => {
              clearAll(); setConfirmClear(false); setNotice('All items are off screen.');
              requestAnimationFrame(() => stage.current?.querySelector<HTMLButtonElement>('[data-placed-open-inventory]')?.focus({preventScroll:true}));
            }}>Put away all</button>
            <button type="button" className="min-h-9 rounded-md px-2 text-left hover:bg-[var(--sk-surface)]" onClick={() => {setConfirmClear(false); requestAnimationFrame(() => stage.current?.querySelector<HTMLButtonElement>('[data-clear-all-trigger]')?.focus());}}>Cancel</button>
          </div>
        </>}
    </div> : null}
    {rows.length ? <ul className="space-y-1.5" aria-label="Items on screen">
      {rows.map(({key, name, detail, thumbnail, edit, stow, stowLabel}) => {
        const copy = (names.get(name) ?? 0) + 1; names.set(name,copy);
        const label = (totals.get(name) ?? 0) > 1 ? name + ' ' + copy : name;
        return <li key={key} data-placed-item={key} className="rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface-raised)] px-2 py-1.5">
          <div className="flex items-center gap-2">
            {thumbnail ? <img src={thumbnail} alt="" loading="lazy" className="h-8 w-8 shrink-0 object-contain" />
              : <CompanionMenuArt kind="placed" />}
            <div className="min-w-0 flex-1"><div className="break-words font-semibold">{label}</div><div className="text-[11px] text-[var(--sk-ink-soft)]">{detail}</div></div>
          </div>
          <div className="mt-1 flex justify-end gap-1">
            {edit && <button type="button" aria-label={'Edit ' + label} onClick={edit}
              className="flex min-h-9 items-center gap-1 rounded-md px-2 text-[11px] font-semibold hover:bg-[var(--sk-surface)]">
              Edit <ChevronRight size={13} aria-hidden="true" />
            </button>}
            <button type="button" aria-label={(stowLabel ?? 'Put away') + ' ' + label} onClick={() => {
              const list = stage.current;
              const rowIndex = list ? Array.from(list.querySelectorAll('[data-placed-item]')).findIndex(el => el.getAttribute('data-placed-item') === key) : -1;
              stow(); setNotice(label + ' is off screen.');
              requestAnimationFrame(() => {
                const remaining = list?.querySelectorAll('[data-placed-item]');
                const target = remaining?.[Math.min(Math.max(0,rowIndex),remaining.length-1)]?.querySelector('button') ?? list?.querySelector('[data-placed-open-inventory]');
                (target as HTMLElement | undefined)?.focus({preventScroll:true});
              });
            }} className="min-h-9 rounded-md border border-[var(--sk-border)] px-2 text-[11px] hover:bg-[var(--sk-surface)]">
              {stowLabel ?? 'Put away'}
            </button>
          </div>
        </li>;
      })}
    </ul> : <button type="button" data-placed-open-inventory onClick={openInventory}
      className="min-h-10 rounded-md border border-[var(--sk-border)] px-3 font-semibold hover:bg-[var(--sk-surface-raised)]">Open Inventory</button>}
    <p role="status" className="sr-only">{notice}</p>
  </div>;
}
