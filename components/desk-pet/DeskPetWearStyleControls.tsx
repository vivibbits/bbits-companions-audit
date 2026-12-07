import React from 'react';
import { baseItemId, type PetItem } from '../../lib/desktop/pet/petItems';
import { importWearTexture } from '../../lib/desktop/pet/wearTexture';
import {
  clampWearArtOffset,
  clampWearArtScale,
  DEFAULT_WEAR_ART_SCALE,
  MAX_WEAR_ART_OFFSET,
  MAX_WEAR_ART_SCALE,
  MAX_WEAR_CUSTOM_TEXT_LEN,
  MIN_WEAR_ART_SCALE,
  WEAR_ACCENT_PRESETS,
  WEAR_ART_PRESETS,
  WEAR_COLOR_PRESETS,
  type WearArtId,
  type WearStyle,
} from '../../lib/desktop/pet/settings';

export function DeskPetWearStyleControls({
  item,
  wearStyle,
  onChange,
}: {
  item: PetItem;
  wearStyle?: WearStyle;
  onChange: (patch: Partial<WearStyle> | null) => void;
}) {
  const isScarf = baseItemId(item.id) === 'vivi-pet-clover-neckerchief';
  const art = wearStyle?.art ?? 'default';
  const artScale = clampWearArtScale(wearStyle?.artScale ?? DEFAULT_WEAR_ART_SCALE);
  const image = wearStyle?.artImages?.[item.id];
  const [importing, setImporting] = React.useState(false);
  const [imageError, setImageError] = React.useState<string>();
  const pendingImport = React.useRef(0);
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;
  React.useEffect(() => () => { pendingImport.current++; }, [item.id]);
  const externalText = wearStyle?.customText ?? '';
  const [draftText, setDraftText] = React.useState(externalText);
  React.useEffect(() => {
    setDraftText((prev) => (prev.trim() === externalText ? prev : externalText));
  }, [item.id, externalText]);
  const hasCustomText = draftText.trim().length > 0;
  const showPatternPosition = Boolean(image) || art !== 'default' || hasCustomText;
  const canShiftHorizontally = Boolean(image) || !isScarf || art !== 'stripes' || hasCustomText;
  const patternX = clampWearArtOffset(wearStyle?.artX);
  const patternY = clampWearArtOffset(wearStyle?.artY);
  const showPatternSize = isScarf || showPatternPosition;
  const showCustomText = isScarf || Boolean(image) || art === 'newyear' || hasCustomText;

  const addTexture = async (file: File) => {
    const request = ++pendingImport.current;
    setImporting(true);
    setImageError(undefined);
    try {
      const texture = await importWearTexture(file);
      if (request === pendingImport.current) onChangeRef.current({ artImages: { [item.id]: texture } });
    } catch (error) {
      if (request === pendingImport.current) setImageError(error instanceof Error ? error.message : 'Could not import the image.');
    } finally {
      if (request === pendingImport.current) setImporting(false);
    }
  };

  return (
    <div
      data-wear-style-controls={item.id}
      className="mx-1.5 mb-1.5 space-y-1.5 rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface-raised)]/55 p-2"
    >
      <div className="flex items-center justify-between text-[10px] font-medium text-[var(--sk-ink-soft)]">
        <span>Color</span>
        {wearStyle ? (
          <button
            type="button"
            className="text-[10px] underline hover:text-[var(--sk-ink)]"
            onClick={() => onChange(null)}
          >
            Reset
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {WEAR_COLOR_PRESETS.map((c) => {
          const active = wearStyle?.color?.toLowerCase() === c.hex.toLowerCase();
          return (
            <button
              key={c.hex}
              type="button"
              title={c.name}
              aria-label={`${item.displayName} color ${c.name}`}
              className={`h-4 w-4 rounded-full border transition-transform ${
                active ? 'scale-110 border-white ring-1 ring-[var(--sk-accent)]' : 'border-[var(--sk-border)]'
              }`}
              style={{ backgroundColor: c.hex }}
              onClick={() => onChange({ color: c.hex })}
            />
          );
        })}
        <label
          title="Custom color"
          className="flex h-4 w-4 cursor-pointer items-center justify-center rounded-full border border-[var(--sk-border)] bg-[var(--sk-surface)] text-[9px] font-bold"
        >
          +
          <input
            type="color"
            className="sr-only"
            value={wearStyle?.color ?? '#d9383a'}
            onChange={(e) => onChange({ color: e.target.value })}
          />
        </label>
      </div>

      <div className="text-[10px] font-medium text-[var(--sk-ink-soft)]">Trim / Pattern color</div>
      <div className="flex flex-wrap items-center gap-1">
        {WEAR_ACCENT_PRESETS.map((c) => {
          const active = wearStyle?.accentColor?.toLowerCase() === c.hex.toLowerCase();
          return (
            <button
              key={c.hex}
              type="button"
              title={c.name}
              aria-label={`${item.displayName} trim ${c.name}`}
              className={`h-4 w-4 rounded-full border transition-transform ${
                active ? 'scale-110 border-white ring-1 ring-[var(--sk-accent)]' : 'border-[var(--sk-border)]'
              }`}
              style={{ backgroundColor: c.hex }}
              onClick={() => onChange({ accentColor: c.hex })}
            />
          );
        })}
        <label
          title="Custom trim color"
          className="flex h-4 w-4 cursor-pointer items-center justify-center rounded-full border border-[var(--sk-border)] bg-[var(--sk-surface)] text-[9px] font-bold"
        >
          +
          <input
            type="color"
            className="sr-only"
            value={wearStyle?.accentColor ?? '#faf6f0'}
            onChange={(e) => onChange({ accentColor: e.target.value })}
          />
        </label>
      </div>

      {!image ? <>
      <div className="text-[10px] font-medium text-[var(--sk-ink-soft)]">Pattern / Art</div>
      <div className="flex flex-wrap gap-1">
        {WEAR_ART_PRESETS.map((artOpt) => {
          const activeArt = art === artOpt.id;
          return (
            <button
              key={artOpt.id}
              type="button"
              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                activeArt
                  ? 'border-[var(--sk-accent)] bg-[var(--sk-surface)] text-[var(--sk-ink)]'
                  : 'border-[var(--sk-border)] text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface)]'
              }`}
              onClick={() => onChange({ art: artOpt.id as WearArtId })}
            >
              {artOpt.label}
            </button>
          );
        })}
      </div>
      </> : null}

      <div className="space-y-1 pt-0.5 text-[10px] text-[var(--sk-ink-soft)]">
        {image ? <img src={image} alt="Custom texture preview" className="h-10 w-10 rounded border border-[var(--sk-border)] object-contain" /> : null}
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="relative rounded border border-[var(--sk-border)] bg-[var(--sk-surface)] px-2 py-1 font-medium focus-within:outline focus-within:outline-[var(--sk-accent)]">
            {importing ? 'Preparing image…' : image ? 'Replace texture image' : 'Add texture image'}
            <input type="file" aria-label="Texture image" accept="image/png,image/jpeg,image/webp"
              disabled={importing} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                if (file) void addTexture(file);
              }} />
          </label>
          {image ? <button type="button" className="underline hover:text-[var(--sk-ink)]" disabled={importing}
            onClick={() => onChange({ artImages: { [item.id]: '' } })}>
            Remove image
          </button> : null}
        </div>
        {imageError ? <p role="alert">{imageError}</p> : null}
      </div>

      {showPatternSize ? (
        <label className="block space-y-0.5 pt-0.5">
          <div className="flex items-center justify-between text-[10px] font-medium text-[var(--sk-ink-soft)]">
            <span>Pattern size</span>
            <span className="font-mono tabular-nums text-[var(--sk-ink)]">{Math.round(artScale * 100)}%</span>
          </div>
          <input
            type="range"
            aria-label="Pattern size"
            min={MIN_WEAR_ART_SCALE}
            max={MAX_WEAR_ART_SCALE}
            step={0.05}
            value={artScale}
            className="w-full cursor-pointer accent-[var(--sk-accent)]"
            onChange={(e) => onChange({ artScale: Number(e.target.value) })}
          />
        </label>
      ) : null}

      {showPatternPosition ? (
        <div className="space-y-1 pt-0.5">
          <div className="flex flex-wrap items-center justify-between gap-x-2 text-[10px] text-[var(--sk-ink-soft)]">
            <span className="font-medium">Pattern position</span>
            <button type="button" className="underline hover:text-[var(--sk-ink)]" disabled={!patternX && !patternY}
              onClick={() => onChange({ artX: 0, artY: 0 })}>
              Reset position
            </button>
          </div>
          {([
            ['artX', 'Pattern left / right', 'Left / right', patternX],
            ['artY', 'Pattern up / down', 'Up / down', patternY],
          ] as const).filter(([axis]) => axis === 'artY' || canShiftHorizontally).map(([axis, name, label, value]) => (
            <label key={axis} className="block space-y-0.5 text-[10px] text-[var(--sk-ink-soft)]">
              <span className="flex justify-between gap-1">
                <span>{label}</span>
                <span className="font-mono tabular-nums text-[var(--sk-ink)]">{value > 0 ? '+' : ''}{value}%</span>
              </span>
              <input type="range" aria-label={name} min={-MAX_WEAR_ART_OFFSET} max={MAX_WEAR_ART_OFFSET}
                step={1} value={value} className="w-full cursor-pointer accent-[var(--sk-accent)]"
                onChange={(e) => onChange({ [axis]: Number(e.target.value) })} />
            </label>
          ))}
        </div>
      ) : null}

      {showCustomText ? (
        <div className="space-y-0.5 pt-0.5">
          <div className="flex items-center justify-between text-[10px] font-medium text-[var(--sk-ink-soft)]">
            <span>Custom text</span>
            {draftText ? (
              <button
                type="button"
                className="text-[10px] underline hover:text-[var(--sk-ink)]"
                onClick={() => {
                  setDraftText('');
                  onChange({ customText: '' });
                }}
              >
                Clear
              </button>
            ) : null}
          </div>
          <input
            type="text"
            aria-label="Custom text"
            maxLength={MAX_WEAR_CUSTOM_TEXT_LEN}
            placeholder="e.g. 2026"
            value={draftText}
            className="w-full rounded border border-[var(--sk-border)] bg-[var(--sk-surface)] px-2 py-1 text-[11px] text-[var(--sk-ink)] placeholder:text-[var(--sk-ink-soft)]/60"
            onKeyDown={(e) => {
              if (e.key !== 'Escape') e.stopPropagation();
            }}
            onChange={(e) => {
              const next = e.target.value;
              setDraftText(next);
              onChange({ customText: next });
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
