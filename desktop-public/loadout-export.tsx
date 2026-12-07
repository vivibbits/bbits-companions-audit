import React from 'react';
import { createLoadout } from '../companion/src/loadout';
import { createGardenLoadout } from './garden-loadout';
import type { LocalPack } from '../companion/src/library';

type PackKind = LocalPack['kind'];

type ImportedPack = LocalPack & { id: string };
type SlotSelection = Partial<Record<PackKind, string>>;

function slotPacks(packs: readonly ImportedPack[], kind: PackKind): ImportedPack[] {
  return packs.filter(pack => pack.kind === kind);
}

export function PublicLoadoutExport({ revision, readPacks }: { revision: number; readPacks: () => Promise<ImportedPack[]> }) {
  const [packs, setPacks] = React.useState<ImportedPack[] | null>(null);
  const [selection, setSelection] = React.useState<SlotSelection>({});
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState('');

  React.useEffect(() => {
    let cancelled = false;
    void readPacks().then(available => {
      if (!cancelled) setPacks(available);
    }, error => {
      if (cancelled) return;
      setPacks([]);
      setMessage(error instanceof Error ? error.message : 'Could not read imported packs.');
    });
    return () => { cancelled = true; };
  }, [revision, readPacks]);

  function pick(kind: PackKind) {
    const candidates = slotPacks(packs ?? [], kind);
    const chosen = selection[kind];
    return chosen === '' ? undefined : candidates.find(pack => pack.id === chosen) ?? candidates[0];
  }

  async function exportLoadout(target: 'desktop' | 'garden') {
    if (!packs) return;
    const selected = [pick('pet'), pick('item')].filter(pack => pack !== undefined);
    if (!selected.length) {
      setMessage('Choose a pet or item to export.');
      return;
    }

    setBusy(true);
    setMessage('');
    try {
      const blob = await (target === 'garden' ? createGardenLoadout(selected) : createLoadout(selected));
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = target === 'garden' ? 'lifequest-garden-loadout.lqcompanion' : 'lifequest-loadout.lqcompanion';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMessage(target === 'garden' ? 'Copy this loadout to the Creator Packs folder in Unity Garden.' : 'Loadout ready to import in LifeQuest.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not create the loadout.');
    } finally {
      setBusy(false);
    }
  }

  function packSelector(kind: PackKind, label: string) {
    const matching = packs ? slotPacks(packs, kind) : [];
    return <label key={kind}>
      {label}
      <select disabled={busy || !matching.length} value={pick(kind)?.id ?? ''} onChange={event => setSelection(previous => ({ ...previous, [kind]: event.target.value }))}>
        <option value="">Do not include</option>
        {matching.map(pack => <option key={pack.id} value={pack.id}>
          {pack.filename}
        </option>)}
      </select>
    </label>;
  }

  return <fieldset>
    <legend>Export a loadout</legend>
    {packs === null && <p role="status">Loading imported packs…</p>}
    {packs !== null && <>
      {packSelector('pet', 'Pet to export')}
      {packSelector('item', 'Item to export')}
      {packs.length === 0 && !message && <p>No imported packs are available yet.</p>}
      <button type="button" disabled={busy || !pick('pet') && !pick('item')} onClick={() => void exportLoadout('desktop')}>
        {busy ? 'Preparing…' : 'Export loadout'}
      </button>
      <button type="button" disabled={busy || !pick('pet') && !pick('item')} onClick={() => void exportLoadout('garden')}>
        Export for Unity Garden
      </button>
    </>}
    {message && <p role="status">{message}</p>}
  </fieldset>;
}
