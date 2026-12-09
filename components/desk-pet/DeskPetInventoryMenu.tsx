import { canWearPetItem } from '../../lib/desktop/pet/petItems';
import React from 'react';
import { PET_ITEM_CATALOG, supportsPetItem, type PetItem } from '../../lib/desktop/pet/petItems';
import { favoritePetItem, unlockPetItem, type PetInventory } from '../../lib/desktop/pet/sharedInventory';
import { loadPropSnapshot } from '../../lib/desktop/pet/propSnapshots';
import { getFallbackToySnapshots, loadToySnapshot, type RenderableToyKind } from '../../lib/desktop/pet/toySnapshots';

type ShopFilter = 'all' | 'wear' | 'place' | 'toy' | 'food' | 'fav';

const FILTERS: ReadonlyArray<{ id: ShopFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'wear', label: 'Wear' },
  { id: 'place', label: 'Beds & items' },
  { id: 'toy', label: 'Toys' },
  { id: 'food', label: 'Food' },
  { id: 'fav', label: '★' },
];

const PAGE_SIZE = 6;
const thumbCache = new Map<string, string>();

function matchesFilter(item: PetItem, filter: ShopFilter, favorite: boolean): boolean {
  if (filter === 'all') return true;
  if (filter === 'fav') return favorite;
  if (filter === 'food') return Boolean(item.food) || item.behaviour === 'treat';
  if (filter === 'toy') return item.group === 'toy' && !item.food && item.behaviour !== 'treat';
  return item.group === filter;
}

function groupBadge(item: PetItem): string {
  if (item.group === 'wear') return 'Wear';
  if (item.group === 'place') return 'Home';
  if (item.food || item.behaviour === 'treat') return 'Food';
  return 'Toy';
}

function placementLabel(item: PetItem): string {
  if (item.group === 'place') return 'Place';
  if (item.group === 'wear') return 'Equip';
  return item.behaviour === 'treat' ? 'Use' : 'Spawn';
}

function ItemThumbnail({ item, sizeClass }: { item: PetItem; sizeClass: string }) {
  const kind: RenderableToyKind = item.group === 'toy' ? (item.behaviour as RenderableToyKind) : 'yarn';
  const [src, setSrc] = React.useState<string>(() => item.icon || thumbCache.get(item.id) || (item.group === 'toy' ? getFallbackToySnapshots()[kind] : ''));

  React.useEffect(() => {
    if (item.icon) {
      setSrc(item.icon);
      return;
    }
    const cached = thumbCache.get(item.id);
    if (cached) {
      setSrc(cached);
      return;
    }
    let active = true;
    const promise = item.group === 'place'
      ? loadPropSnapshot(item.id).then((s) => s.back)
      : loadToySnapshot(kind, item.id.startsWith('desk-') ? null : item.id);
    void promise.then((url) => {
      if (!url) return;
      thumbCache.set(item.id, url);
      if (active) setSrc(url);
    }).catch(() => {});
    return () => { active = false; };
  }, [item.id, item.icon, item.group, kind]);

  if (!src) {
    return <span className={`${sizeClass} flex items-center justify-center rounded-md bg-[var(--sk-surface-raised)] text-[10px] font-semibold text-[var(--sk-ink-soft)]`}>
      {groupBadge(item)}
    </span>;
  }
  return <img src={src} alt={item.displayName} className={`${sizeClass} object-contain select-none`} draggable={false} />;
}

export function DeskPetInventoryMenu({ page, inventory, targetKind, canUse, use, beds, customize }: {
  page: 'inventory' | 'shop';
  targetKind?: string;
  inventory: PetInventory;
  canUse: (item: PetItem) => boolean;
  use: (item: PetItem) => void;
  beds?: React.ReactNode;
  customize?: (item: PetItem) => React.ReactNode;
}) {
  const [filter, setFilter] = React.useState<ShopFilter>('all');
  const [pageIdx, setPageIdx] = React.useState(0);
  const [inspecting, inspect] = React.useState<PetItem | null>(null);

  const visibleBase = React.useMemo(
    () => PET_ITEM_CATALOG.filter((item) => (!targetKind || canWearPetItem(targetKind, item.id)) && (page === 'shop' || item.group === 'place' || inventory[item.id]?.owned === 'true')),
    [page, inventory, targetKind],
  );
  const filtered = React.useMemo(
    () => visibleBase.filter((item) => matchesFilter(item, filter, inventory[item.id]?.favorite === 'true')),
    [visibleBase, filter, inventory],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(pageIdx, totalPages - 1);
  const pageItems = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  React.useEffect(() => {
    setPageIdx(0);
    inspect(null);
  }, [page, targetKind]);

  if (inspecting) {
    const owned = inventory[inspecting.id]?.owned === 'true';
    const supported = supportsPetItem(inspecting, 'desktop');
    const favorite = inventory[inspecting.id]?.favorite === 'true';
    return (
      <div className="space-y-2 px-1 py-0.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            className="rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface-raised)] hover:text-[var(--sk-ink)]"
            onClick={() => inspect(null)}
          >
            ‹ Back to grid
          </button>
          <button
            type="button"
            aria-label={`Favorite ${inspecting.displayName}`}
            aria-pressed={favorite}
            className="rounded-lg px-2 py-1 text-sm hover:bg-[var(--sk-surface-raised)]"
            onClick={() => favoritePetItem(inspecting.id)}
          >
            {favorite ? '★' : '☆'}
          </button>
        </div>

        <div className="flex flex-col items-center gap-2 rounded-xl border border-[var(--sk-border)] bg-[var(--sk-surface-raised)]/55 p-3 text-center">
          <div className="flex h-28 w-28 items-center justify-center rounded-xl bg-[var(--sk-surface)]/90 p-2 shadow-inner">
            <ItemThumbnail item={inspecting} sizeClass="h-24 w-24" />
          </div>
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-[var(--sk-ink)]">{inspecting.displayName}</div>
            <div className="flex items-center justify-center gap-1.5 text-[10px] text-[var(--sk-ink-soft)]">
              <span className="rounded bg-[var(--sk-surface)] px-1.5 py-0.5">{groupBadge(inspecting)}</span>
              {!supported ? <span className="rounded bg-[var(--sk-surface)] px-1.5 py-0.5 font-medium">Unity Only</span> : null}
            </div>
          </div>
          {!supported ? (
            <p className="text-[11px] leading-snug text-[var(--sk-ink-soft)]">
              {inspecting.platformNote ?? 'This item can only be used in the Unity 3D world.'}
            </p>
          ) : null}
          {owned ? (
            <button
              type="button"
              disabled={!supported || !canUse(inspecting)}
              className="w-full rounded-lg bg-[var(--sk-accent)] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:brightness-105 disabled:opacity-45"
              onClick={() => use(inspecting)}
            >
              {inspecting.group === 'place' ? 'Place in world' : placementLabel(inspecting)}
            </button>
          ) : (
            <button
              type="button"
              className="w-full rounded-lg border border-[var(--sk-accent)] bg-[var(--sk-surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--sk-accent)] transition hover:bg-[var(--sk-surface-raised)]"
              onClick={() => unlockPetItem(inspecting.id)}
            >
              Unlock
            </button>
          )}
          {owned && supported ? customize?.(inspecting) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2 px-1 py-0.5">
      {/* Category tabs */}
      <div role="tablist" aria-label="Item categories" className="flex flex-wrap gap-1">
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                active
                  ? 'bg-[var(--sk-accent)] text-white shadow-sm'
                  : 'bg-[var(--sk-surface-raised)]/70 text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface-raised)] hover:text-[var(--sk-ink)]'
              }`}
              onClick={() => { setFilter(f.id); setPageIdx(0); }}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* 2-column visual card grid */}
      {filter === 'place' ? beds : null}
      {pageItems.length === 0 && !(filter === 'place' && beds) ? (
        <div className="rounded-xl border border-dashed border-[var(--sk-border)] px-3 py-6 text-center text-[11px] text-[var(--sk-ink-soft)]">
          No items in this category yet.
        </div>
      ) : (
        <div data-deskpet-item-grid="true" className="grid grid-cols-2 gap-1.5">
          {pageItems.map((item) => {
            const owned = inventory[item.id]?.owned === 'true';
            const supported = supportsPetItem(item, 'desktop');
            const favorite = inventory[item.id]?.favorite === 'true';
            const actionLabel = owned
              ? placementLabel(item)
              : 'Unlock';
            return (
              <div
                key={item.id}
                data-item-card={item.id}
                className="flex flex-col justify-between gap-1 rounded-xl border border-[var(--sk-border)] bg-[var(--sk-surface-raised)]/45 p-1.5 transition hover:border-[var(--sk-accent)]/60"
              >
                <div className="relative flex h-16 items-center justify-center rounded-lg bg-[var(--sk-surface)]/80 p-1">
                  <button
                    type="button"
                    aria-label={`Inspect ${item.displayName}`}
                    className="flex h-full w-full items-center justify-center rounded-md hover:opacity-90"
                    onClick={() => inspect(item)}
                  >
                    <ItemThumbnail item={item} sizeClass="h-14 w-14" />
                  </button>
                  <span className="pointer-events-none absolute left-1 top-1 rounded bg-[var(--sk-surface-raised)]/90 px-1 py-0.2 text-[9px] font-medium text-[var(--sk-ink-soft)]">
                    {!supported ? 'Unity' : groupBadge(item)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Favorite ${item.displayName}`}
                    aria-pressed={favorite}
                    className={`absolute right-0.5 top-0.5 rounded px-1 text-[11px] leading-none hover:bg-[var(--sk-surface-raised)] ${
                      favorite ? 'text-amber-400' : 'text-[var(--sk-ink-soft)]'
                    }`}
                    onClick={() => favoritePetItem(item.id)}
                  >
                    {favorite ? '★' : '☆'}
                  </button>
                </div>

                <button
                  type="button"
                  title={item.displayName}
                  className="truncate text-left text-[11px] font-semibold text-[var(--sk-ink)] hover:underline"
                  onClick={() => inspect(item)}
                >
                  {item.displayName}
                </button>

                {owned ? (
                  <button
                    type="button"
                    disabled={!supported || !canUse(item)}
                    title={!supported ? (item.platformNote ?? 'Unity only') : undefined}
                    className="w-full rounded-md bg-[var(--sk-surface)] px-2 py-1 text-[10px] font-semibold text-[var(--sk-ink)] transition hover:bg-[var(--sk-accent)] hover:text-white disabled:opacity-45"
                    onClick={() => use(item)}
                  >
                    {actionLabel}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="w-full rounded-md border border-[var(--sk-border)] bg-[var(--sk-surface)] px-2 py-1 text-[10px] font-semibold text-[var(--sk-accent)] transition hover:border-[var(--sk-accent)] hover:bg-[var(--sk-surface-raised)]"
                    onClick={() => unlockPetItem(item.id)}
                  >
                    Unlock
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination controls */}
      {totalPages > 1 ? (
        <div className="flex items-center justify-between border-t border-[var(--sk-border)] pt-1.5 text-[10px] text-[var(--sk-ink-soft)]">
          <button
            type="button"
            disabled={safePage === 0}
            className="rounded-md px-2 py-0.5 font-semibold hover:bg-[var(--sk-surface-raised)] disabled:opacity-40"
            onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
          >
            ‹ Prev
          </button>
          <span className="font-medium tabular-nums">
            Page {safePage + 1} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages - 1}
            className="rounded-md px-2 py-0.5 font-semibold hover:bg-[var(--sk-surface-raised)] disabled:opacity-40"
            onClick={() => setPageIdx((p) => Math.min(totalPages - 1, p + 1))}
          >
            Next ›
          </button>
        </div>
      ) : null}
    </div>
  );
}
