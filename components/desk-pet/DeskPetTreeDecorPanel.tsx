import React from 'react';
import {
  DEFAULT_TREE_DECOR_CONFIG,
  TREE_PALETTE_PRESETS,
  TREE_POT_COLOR_PRESETS,
  TREE_VFX_PRESETS,
  type CustomTreeOrnament,
  type CustomTreeOrnamentKind,
  type TreeDecorConfig,
  type TreePaletteId,
  type TreePotStyle,
  type TreeTopperStyle,
  type TreeVfxId,
} from '../../lib/desktop/pet/settings';

const POT_OPTIONS: ReadonlyArray<{ id: TreePotStyle; label: string }> = [
  { id: 'ceramic', label: 'Ceramic' },
  { id: 'wood', label: 'Wood' },
  { id: 'none', label: 'None' },
];

const TOPPER_OPTIONS: ReadonlyArray<{ id: TreeTopperStyle; label: string }> = [
  { id: 'star', label: 'Star' },
  { id: 'bow', label: 'Bow' },
  { id: 'none', label: 'None' },
];

const LAYER_TOGGLES: ReadonlyArray<{
  key: 'baubles' | 'lights' | 'garland' | 'bows' | 'bells' | 'gifts';
  label: string;
}> = [
  { key: 'baubles', label: 'Baubles' },
  { key: 'lights', label: 'Lights' },
  { key: 'garland', label: 'Garland' },
  { key: 'bows', label: 'Bows' },
  { key: 'bells', label: 'Bells' },
  { key: 'gifts', label: 'Gifts' },
];

const ORNAMENT_ADD_KINDS: ReadonlyArray<{
  kind: CustomTreeOrnamentKind;
  label: string;
  defaultColor: string;
}> = [
  { kind: 'bow', label: '+ Bow', defaultColor: '#f48fb1' },
  { kind: 'bells', label: '+ Bells', defaultColor: '#eab308' },
  { kind: 'bauble', label: '+ Bauble', defaultColor: '#f48fb1' },
  { kind: 'mikan', label: '+ Mikan', defaultColor: '#f97316' },
  { kind: 'light', label: '+ Light', defaultColor: '#ffe8b8' },
  { kind: 'star', label: '+ Star', defaultColor: '#ffd75e' },
];

export interface DeskPetTreeDecorPanelProps {
  value?: TreeDecorConfig;
  onChange: (next: TreeDecorConfig) => void;
  /** False for the 2 finished all-in-one trees (only shows Lights On/Off & VFX). */
  isDiy?: boolean;
  /** When set, renders a button to open the dedicated 360° 3D Tree Decorator Studio. */
  onOpenStudio?: () => void;
}

/**
 * Workshop-style Tree Decorator controls for holiday trees: lights switch,
 * real-time ambient VFX, plus DIY pot/topper/layer/palette & custom ornament placement.
 */
export function DeskPetTreeDecorPanel({
  value,
  onChange,
  isDiy = true,
  onOpenStudio,
}: DeskPetTreeDecorPanelProps) {
  const cfg: TreeDecorConfig = { ...DEFAULT_TREE_DECOR_CONFIG, ...(value ?? {}) };
  const custom = cfg.customOrnaments ?? [];
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (custom.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (!selectedId || !custom.some((o) => o.id === selectedId)) {
      setSelectedId(custom[custom.length - 1].id);
    }
  }, [custom, selectedId]);

  const activeOrnament = custom.find((o) => o.id === selectedId) ?? custom[custom.length - 1] ?? null;

  const patchConfig = (patch: Partial<TreeDecorConfig>) => {
    onChange(isDiy ? { ...cfg, ...patch } : { ...(value ?? {}), ...patch });
  };

  const applyPreset = (full: boolean) => {
    patchConfig({
      pot: cfg.pot ?? 'ceramic',
      potColor: cfg.potColor ?? DEFAULT_TREE_DECOR_CONFIG.potColor,
      topper: full ? 'star' : 'none',
      baubles: full,
      lights: full,
      garland: full,
      bows: full,
      bells: full,
      gifts: full,
      palette: cfg.palette ?? 'pastel',
    });
  };

  const addOrnament = (kind: CustomTreeOrnamentKind, defaultColor: string) => {
    const idx = custom.length;
    const nextOrnament: CustomTreeOrnament = {
      id: `orn-${Date.now().toString(36)}-${idx}`,
      kind,
      height: Number((0.28 + ((idx * 0.19) % 0.56)).toFixed(2)),
      angleDeg: ((idx * 55) % 140) - 65,
      scale: 1,
      color: defaultColor,
    };
    const nextList = [...custom, nextOrnament];
    setSelectedId(nextOrnament.id);
    patchConfig({ customOrnaments: nextList });
  };

  const updateSelectedOrnament = (patch: Partial<CustomTreeOrnament>) => {
    if (!activeOrnament) return;
    patchConfig({
      customOrnaments: custom.map((o) => (o.id === activeOrnament.id ? { ...o, ...patch } : o)),
    });
  };

  const removeOrnament = (ornamentId: string) => {
    patchConfig({
      customOrnaments: custom.filter((o) => o.id !== ornamentId),
    });
  };

  const activePot = cfg.pot ?? 'ceramic';
  const activePotColor = cfg.potColor ?? DEFAULT_TREE_DECOR_CONFIG.potColor!;
  const activeTopper = cfg.topper ?? 'star';
  const activePalette = cfg.palette ?? 'pastel';
  const lightsOn = cfg.lightsOn !== false;
  const activeVfx: TreeVfxId = cfg.vfx ?? 'none';

  return (
    <div
      data-tree-decor-panel="true"
      className="mb-1.5 space-y-2 border-b border-[var(--sk-border)] px-2 pb-2 pt-1 text-[11px]"
    >
      {onOpenStudio ? (
        <button
          type="button"
          className="w-full rounded-lg border border-[var(--sk-accent)] bg-[var(--sk-accent)]/15 px-2.5 py-1.5 text-center text-[11px] font-semibold text-[var(--sk-ink)] transition-colors hover:bg-[var(--sk-accent)]/25"
          onClick={onOpenStudio}
        >
          Open 3D Tree Studio
        </button>
      ) : null}

      {/* Lights On/Off switch + ambient Tree VFX */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-medium text-[var(--sk-ink-soft)]">Tree lights</span>
          <button
            type="button"
            aria-pressed={lightsOn}
            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              lightsOn
                ? 'border-[var(--sk-accent)] bg-[var(--sk-accent)] text-white'
                : 'border-[var(--sk-border)] bg-[var(--sk-surface-raised)]/60 text-[var(--sk-ink-soft)]'
            }`}
            onClick={() => patchConfig({ lightsOn: !lightsOn })}
          >
            {lightsOn ? 'Lights: ON' : 'Lights: OFF'}
          </button>
        </div>

        <div className="space-y-1">
          <div className="text-[10px] font-medium text-[var(--sk-ink-soft)]">Tree VFX</div>
          <div className="grid grid-cols-3 gap-1">
            {TREE_VFX_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                aria-pressed={activeVfx === preset.id}
                className={`rounded-md border px-1.5 py-1 text-[10px] transition-colors ${
                  activeVfx === preset.id
                    ? 'border-[var(--sk-accent)] bg-[var(--sk-surface-raised)] font-semibold text-[var(--sk-ink)]'
                    : 'border-[var(--sk-border)] text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface-raised)]'
                }`}
                onClick={() => patchConfig({ vfx: preset.id })}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {isDiy ? (
        <>
          <div className="flex items-center justify-between gap-1 border-t border-[var(--sk-border)] pt-1.5">
            <span className="font-medium text-[var(--sk-ink-soft)]">Tree Decorator</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="rounded border border-[var(--sk-border)] px-1.5 py-0.5 text-[10px] hover:bg-[var(--sk-surface-raised)]"
                onClick={() => applyPreset(true)}
              >
                Full Decor
              </button>
              <button
                type="button"
                className="rounded border border-[var(--sk-border)] px-1.5 py-0.5 text-[10px] hover:bg-[var(--sk-surface-raised)]"
                onClick={() => applyPreset(false)}
              >
                Bare Tree
              </button>
            </div>
          </div>

      {/* Pot style + color */}
      <div className="space-y-1">
        <div className="text-[10px] font-medium text-[var(--sk-ink-soft)]">Pot</div>
        <div className="grid grid-cols-3 gap-1">
          {POT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={activePot === opt.id}
              className={`rounded-md border px-1.5 py-1 text-[10px] transition-colors ${
                activePot === opt.id
                  ? 'border-[var(--sk-accent)] bg-[var(--sk-surface-raised)] font-semibold text-[var(--sk-ink)]'
                  : 'border-[var(--sk-border)] text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface-raised)]'
              }`}
              onClick={() => patchConfig({ pot: opt.id })}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {activePot === 'ceramic' ? (
          <div className="flex items-center gap-1 pt-0.5">
            {TREE_POT_COLOR_PRESETS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.name}
                aria-label={`Pot color ${c.name}`}
                className={`h-4 w-4 rounded-full border ${
                  activePotColor.toLowerCase() === c.hex.toLowerCase()
                    ? 'scale-110 border-[var(--sk-ink)] ring-1 ring-[var(--sk-accent)]'
                    : 'border-[var(--sk-border)]'
                }`}
                style={{ backgroundColor: c.hex }}
                onClick={() => patchConfig({ potColor: c.hex })}
              />
            ))}
            <input
              type="color"
              aria-label="Custom pot color"
              value={activePotColor}
              onChange={(e) => patchConfig({ potColor: e.target.value })}
              className="ml-auto h-4 w-6 cursor-pointer rounded border border-[var(--sk-border)] bg-transparent p-0"
            />
          </div>
        ) : null}
      </div>

      {/* Topper */}
      <div className="space-y-1">
        <div className="text-[10px] font-medium text-[var(--sk-ink-soft)]">Topper</div>
        <div className="grid grid-cols-3 gap-1">
          {TOPPER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={activeTopper === opt.id}
              className={`rounded-md border px-1.5 py-1 text-[10px] transition-colors ${
                activeTopper === opt.id
                  ? 'border-[var(--sk-accent)] bg-[var(--sk-surface-raised)] font-semibold text-[var(--sk-ink)]'
                  : 'border-[var(--sk-border)] text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface-raised)]'
              }`}
              onClick={() => patchConfig({ topper: opt.id })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Built-in layers */}
      <div className="space-y-1">
        <div className="text-[10px] font-medium text-[var(--sk-ink-soft)]">Layers</div>
        <div className="grid grid-cols-3 gap-1">
          {LAYER_TOGGLES.map((layer) => {
            const on = cfg[layer.key] !== false;
            return (
              <button
                key={layer.key}
                type="button"
                aria-pressed={on}
                className={`rounded-md border px-1.5 py-1 text-[10px] transition-colors ${
                  on
                    ? 'border-[var(--sk-accent)] bg-[var(--sk-surface-raised)] font-medium text-[var(--sk-ink)]'
                    : 'border-[var(--sk-border)] text-[var(--sk-ink-soft)] opacity-70 hover:bg-[var(--sk-surface-raised)]'
                }`}
                onClick={() => patchConfig({ [layer.key]: !on })}
              >
                {layer.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bauble color theme */}
      <div className="space-y-1">
        <div className="text-[10px] font-medium text-[var(--sk-ink-soft)]">Bauble theme</div>
        <div className="grid grid-cols-4 gap-1">
          {(Object.keys(TREE_PALETTE_PRESETS) as TreePaletteId[]).map((pid) => {
            const preset = TREE_PALETTE_PRESETS[pid];
            return (
              <button
                key={pid}
                type="button"
                aria-pressed={activePalette === pid}
                className={`flex flex-col items-center gap-0.5 rounded-md border px-1 py-1 text-[10px] transition-colors ${
                  activePalette === pid
                    ? 'border-[var(--sk-accent)] bg-[var(--sk-surface-raised)] font-semibold text-[var(--sk-ink)]'
                    : 'border-[var(--sk-border)] text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface-raised)]'
                }`}
                onClick={() => patchConfig({ palette: pid })}
              >
                <span className="flex gap-0.5">
                  {preset.colors.map((hex) => (
                    <span
                      key={hex}
                      className="inline-block h-2 w-2 rounded-full border border-black/15"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </span>
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom freely placed ornaments */}
      <div className="space-y-1.5 border-t border-[var(--sk-border)] pt-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-medium text-[var(--sk-ink-soft)]">
            Custom ornaments ({custom.length})
          </span>
          {custom.length > 0 ? (
            <button
              type="button"
              className="text-[10px] text-[var(--sk-ink-soft)] underline hover:text-[var(--sk-ink)]"
              onClick={() => patchConfig({ customOrnaments: [] })}
            >
              Clear all
            </button>
          ) : null}
        </div>
        <div className="grid grid-cols-3 gap-1">
          {ORNAMENT_ADD_KINDS.map((item) => (
            <button
              key={item.kind}
              type="button"
              className="rounded border border-[var(--sk-border)] px-1.5 py-1 text-[10px] text-[var(--sk-ink)] hover:bg-[var(--sk-surface-raised)]"
              onClick={() => addOrnament(item.kind, item.defaultColor)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {custom.length > 0 ? (
          <div className="space-y-1.5 rounded-md border border-[var(--sk-border)] bg-[var(--sk-surface-raised)]/40 p-1.5">
            <div className="flex flex-wrap gap-1">
              {custom.map((o, idx) => (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={activeOrnament?.id === o.id}
                  className={`rounded border px-1.5 py-0.5 text-[10px] ${
                    activeOrnament?.id === o.id
                      ? 'border-[var(--sk-accent)] bg-[var(--sk-surface)] font-semibold text-[var(--sk-ink)]'
                      : 'border-[var(--sk-border)] text-[var(--sk-ink-soft)]'
                  }`}
                  onClick={() => setSelectedId(o.id)}
                >
                  #{idx + 1} {o.kind}
                </button>
              ))}
            </div>

            {activeOrnament ? (
              <div className="space-y-1">
                <label className="flex items-center justify-between gap-2 text-[10px] text-[var(--sk-ink-soft)]">
                  <span>Height</span>
                  <input
                    type="range"
                    aria-label="Ornament height"
                    min={0.15}
                    max={0.92}
                    step={0.02}
                    value={activeOrnament.height}
                    onChange={(e) => updateSelectedOrnament({ height: Number(e.target.value) })}
                    className="h-1.5 w-28 accent-[var(--sk-accent)]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-[10px] text-[var(--sk-ink-soft)]">
                  <span>Angle</span>
                  <input
                    type="range"
                    aria-label="Ornament angle"
                    min={-180}
                    max={180}
                    step={5}
                    value={activeOrnament.angleDeg}
                    onChange={(e) => updateSelectedOrnament({ angleDeg: Number(e.target.value) })}
                    className="h-1.5 w-28 accent-[var(--sk-accent)]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-[10px] text-[var(--sk-ink-soft)]">
                  <span>Size</span>
                  <input
                    type="range"
                    aria-label="Ornament size"
                    min={0.5}
                    max={1.8}
                    step={0.05}
                    value={activeOrnament.scale ?? 1}
                    onChange={(e) => updateSelectedOrnament({ scale: Number(e.target.value) })}
                    className="h-1.5 w-28 accent-[var(--sk-accent)]"
                  />
                </label>
                <div className="flex items-center justify-between pt-0.5">
                  <label className="flex items-center gap-1.5 text-[10px] text-[var(--sk-ink-soft)]">
                    <span>Color</span>
                    <input
                      type="color"
                      aria-label="Ornament color"
                      value={activeOrnament.color ?? '#f48fb1'}
                      onChange={(e) => updateSelectedOrnament({ color: e.target.value })}
                      className="h-4 w-6 cursor-pointer rounded border border-[var(--sk-border)] bg-transparent p-0"
                    />
                  </label>
                  <button
                    type="button"
                    className="rounded border border-[var(--sk-border)] px-1.5 py-0.5 text-[10px] text-rose-500 hover:bg-rose-500/10"
                    onClick={() => removeOrnament(activeOrnament.id)}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
        </>
      ) : null}
    </div>
  );
}
