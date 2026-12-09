import React from 'react';
import * as THREE from 'three';
import {
  exportMergedWearFitJson,
  getDefaultWearFit,
  getWearFitOverride,
  setWearFitOverride,
  subscribeWearFitOverrides,
  type WearFit,
} from '../../lib/desktop/pet/petWearables';
import { baseItemId, type PetItem } from '../../lib/desktop/pet/petItems';
import type { PetKind } from '../../lib/desktop/pet/petKinds';

const BONES = ['head', 'neck', 'spine', 'root'] as const;

const ROTATION_ORDER = 'YXZ';

// The scarf GLB's origin is below its collar opening.
const SCARF_PIVOT = new THREE.Vector3(0, 0.37, 0.055);

type WearFitPanelProps = { kind: PetKind; petId?: string; petLabel: string; item: PetItem; revealOnOpen?: boolean; onOpenStudio?: () => void };

export function DeskPetWearFitPanel(props: WearFitPanelProps) {
  return <WearFitEditor key={JSON.stringify([props.kind, props.petId, props.item.id])} {...props} />;
}

function WearFitEditor({ kind, petId, petLabel, item, revealOnOpen, onOpenStudio }: WearFitPanelProps) {
  const [defaultFit, setDefaultFit] = React.useState<WearFit>();
  const [copiedLabel, setCopiedLabel] = React.useState<string | null>(null);
  const override = React.useSyncExternalStore(
    subscribeWearFitOverrides,
    () => getWearFitOverride(kind, item.id, petId),
    () => undefined,
  );

  React.useEffect(() => {
    let alive = true;
    void getDefaultWearFit(kind, item.id).then((loaded) => {
      if (alive) setDefaultFit(loaded);
    });
    return () => { alive = false; };
  }, [kind, item.id]);

  const panelRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (revealOnOpen && defaultFit) panelRef.current?.scrollIntoView?.({ block: 'start' });
  }, [revealOnOpen, defaultFit]);

  if (!defaultFit) return <p role="status" className="p-2 text-[var(--sk-ink-soft)]">Loading default fit…</p>;

  const fit = override ?? defaultFit;
  const bones = Array.from(new Set<string>([defaultFit.bone, fit.bone, ...BONES.filter(b => b.toLowerCase() !== defaultFit.bone.toLowerCase())]));
  const baseRotation = new THREE.Quaternion().fromArray(defaultFit.quaternion).normalize();
  const rotation = new THREE.Quaternion().fromArray(fit.quaternion).normalize();
  const relative = new THREE.Euler().setFromQuaternion(
    rotation.clone().multiply(baseRotation.clone().invert()), ROTATION_ORDER,
  );
  const pivot = baseItemId(item.id) === 'vivi-pet-clover-neckerchief' ? SCARF_PIVOT : new THREE.Vector3();
  const pivotOffset = (q: THREE.Quaternion) => pivot.clone().applyQuaternion(q);
  // Display position in the default rotation's frame and bake pivot compensation
  // into the stored transform for renderers and exported fits.
  const position = new THREE.Vector3().fromArray(fit.position)
    .addScaledVector(pivotOffset(rotation).sub(pivotOffset(baseRotation)), fit.scale);
  const calibrated = defaultFit.boneUnitsPerActorUnit;
  const unit = calibrated && Number.isFinite(calibrated) && calibrated > 0 ? calibrated : 1;
  const origin = calibrated ? new THREE.Vector3().fromArray(defaultFit.position) : new THREE.Vector3();
  const sizeBasis = calibrated ? defaultFit.scale : 1;
  const displayPosition = position.clone().sub(origin).divideScalar(unit);
  const commit = (next: WearFit) => setWearFitOverride(kind, item.id, next, petId);
  const hasCustomFit = Boolean(override && JSON.stringify(override) !== JSON.stringify(defaultFit));
  const applyTransform = (nextPosition: THREE.Vector3, nextRotation: THREE.Quaternion, scale: number) => commit({
    ...fit,
    position: nextPosition.clone().addScaledVector(pivotOffset(baseRotation).sub(pivotOffset(nextRotation)), scale).toArray(),
    quaternion: nextRotation.toArray() as WearFit['quaternion'],
    scale,
  });

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLabel(label);
      window.setTimeout(() => setCopiedLabel(null), 1600);
    } catch { /* ignore clipboard errors in headless environments */ }
  };

  return (
    <div
      ref={panelRef}
      style={revealOnOpen ? { scrollMarginTop: 74 } : undefined}
      data-wear-fit-panel={item.id}
      className="mx-1.5 mb-1.5 space-y-1.5 rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface-raised)]/75 p-2 text-[10px]"
    >
      <div className="flex items-center justify-between gap-1">
        <span className="font-semibold text-[var(--sk-ink)]">
          Fit Workshop · {petLabel}
        </span>
        <div className="flex items-center gap-1.5">
          {onOpenStudio ? (
            <button
              type="button"
              className="rounded border border-[var(--sk-border)] bg-[var(--sk-surface)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--sk-accent)] hover:bg-[var(--sk-surface-raised)]"
              onClick={onOpenStudio}
            >
              3D Studio
            </button>
          ) : null}
          {hasCustomFit ? <span className="rounded bg-[var(--sk-surface)] px-1 py-0.5 text-[9px] font-medium text-[var(--sk-accent)]">Custom</span> : null}
          <button type="button" className="underline hover:text-[var(--sk-ink)]" onClick={() => {
            setWearFitOverride(kind, item.id, petId && getWearFitOverride(kind, item.id) ? defaultFit : null, petId);
          }}>
            Restore default fit
          </button>
        </div>
      </div>

      {/* Bone target */}
      <label className="flex items-center justify-between gap-2">
        <span className="text-[var(--sk-ink-soft)]">Bone</span>
        <select
          aria-label="Attach bone"
          className="rounded border border-[var(--sk-border)] bg-[var(--sk-surface)] px-1.5 py-0.5 text-[10px] text-[var(--sk-ink)]"
          value={fit.bone}
          onChange={(e) => commit({ ...fit, bone: e.target.value })}
        >
          {bones.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
      </label>

      {/* Position */}
      {([
        ['Left / Right (X)', 0, -0.6, 0.6, 0.005],
        ['Up / Down (Y)', 1, -0.5, 0.9, 0.005],
        ['Forward / Back (Z)', 2, -0.6, 0.6, 0.005],
      ] as const).map(([label, axis, min, max, step]) => (
        <label key={label} className="block space-y-0.5">
          <div className="flex justify-between text-[var(--sk-ink-soft)]">
            <span>{label}</span>
            <span className="font-mono tabular-nums text-[var(--sk-ink)]">{displayPosition.getComponent(axis).toFixed(3)}</span>
          </div>
          <input
            type="range"
            aria-label={label}
            min={min}
            max={max}
            step={step}
            value={displayPosition.getComponent(axis)}
            className="w-full cursor-pointer accent-[var(--sk-accent)]"
            onChange={(e) => applyTransform(
              position.clone().setComponent(axis, origin.getComponent(axis) + Number(e.target.value) * unit), rotation, fit.scale,
            )}
          />
        </label>
      ))}

      <p className="text-[var(--sk-ink-soft)]">Rotation from default</p>
      {([
        // Keep the middle Euler axis away from its singularity at ±90°.
        ['Tilt (X)', 'x', -89, 89],
        ['Turn (Y)', 'y', -179, 180],
        ['Roll (Z)', 'z', -179, 180],
      ] as const).map(([label, axis, min, max]) => {
        const rounded = Math.round(THREE.MathUtils.radToDeg(relative[axis]));
        const degrees = rounded === -180 ? 180 : rounded;
        return (
          <label key={label} className="block space-y-0.5">
            <div className="flex justify-between text-[var(--sk-ink-soft)]">
              <span>{label}</span>
              <span className="font-mono tabular-nums text-[var(--sk-ink)]">{degrees}°</span>
            </div>
            <input
              type="range"
              aria-label={label}
              min={min}
              max={max}
              step={1}
              value={degrees}
              className="w-full cursor-pointer accent-[var(--sk-accent)]"
              onChange={(e) => {
                const next = relative.clone();
                next[axis] = THREE.MathUtils.degToRad(Number(e.target.value));
                applyTransform(position, new THREE.Quaternion().setFromEuler(next).multiply(baseRotation), fit.scale);
              }}
            />
          </label>
        );
      })}
      <button type="button" className="underline hover:text-[var(--sk-ink)]"
        onClick={() => applyTransform(position, baseRotation, fit.scale)}>
        Reset rotation
      </button>

      {/* Scale */}
      <label className="block space-y-0.5">
        <div className="flex justify-between text-[var(--sk-ink-soft)]">
          <span>Scale</span>
          <span className="font-mono tabular-nums text-[var(--sk-ink)]">{calibrated ? Math.round(fit.scale / sizeBasis * 100) + '% of default' : fit.scale.toFixed(2) + 'x'}</span>
        </div>
        <input
          type="range"
          aria-label="Scale"
          min={0.2}
          max={2.0}
          step={0.02}
          value={fit.scale / sizeBasis}
          className="w-full cursor-pointer accent-[var(--sk-accent)]"
          onChange={(e) => applyTransform(position, rotation, Number(e.target.value) * sizeBasis)}
        />
      </label>

      {/* Export JSON */}
      <div className="flex items-center gap-1 pt-0.5">
        <button
          type="button"
          className="flex-1 rounded border border-[var(--sk-border)] bg-[var(--sk-surface)] px-1.5 py-1 text-[10px] font-medium hover:bg-[var(--sk-surface-raised)]"
          onClick={() => { void copyText('item', JSON.stringify({ [item.id]: fit }, null, 2)); }}
        >
          {copiedLabel === 'item' ? 'Copied item!' : 'Copy item JSON'}
        </button>
        <button
          type="button"
          className="flex-1 rounded border border-[var(--sk-border)] bg-[var(--sk-surface)] px-1.5 py-1 text-[10px] font-medium hover:bg-[var(--sk-surface-raised)]"
          onClick={() => { void exportMergedWearFitJson(petId ? { kind, id: petId } : undefined).then((json) => copyText('all', json)); }}
        >
          {copiedLabel === 'all' ? 'Copied all!' : 'Copy wear-fit.json'}
        </button>
      </div>
    </div>
  );
}
