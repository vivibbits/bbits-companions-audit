import { modelBox, placementOrientation, type PlacementPoint } from './placementOrientation';
import { BED_PX_PER_METRE, BED_SNAPSHOT_PPM, projectBedPoint, settleBedOnFloor, type BedModelSpec, type PetBedInput } from './beds';
import { baseItemId, getItemManifest, getItemPetSurface, getItemSurface, getItemToySupport, getPetItem, isBoxPropId, isBoomboxPropId, stackFootprintHalfW, stackSupportRoom, type PropBehaviour } from './petItems';
import { clampDeskPetScale, clampObjectSize, getDevItemSizeDefault, getPetItemSpawnSize, type PlacedProp } from './settings';
import { monitorAt, nearestWorkArea, normalizedWorkAreas, type Surface, type WorkAreaRect } from './perch';

import { supportHalfSpan } from './modelSupportProfiles';
import { uprightPropGroundContacts } from './propGroundContacts';

/** Tiny edge cushion to keep antialiased bases out of the physical taskbar boundary. */
export const UPRIGHT_CONTACT_CLEARANCE_M = .009;
const uprightContactCache = new Map<string, number>();
function measuredUprightFloor(id: string, yaw: number, spec: BedModelSpec, pose: ReturnType<typeof placementOrientation>): number | undefined {
  const base = baseItemId(id);
  const contacts = uprightPropGroundContacts[base];
  if (!contacts?.length) return undefined;
  const key = base + ':' + yaw;
  const cached = uprightContactCache.get(key);
  if (cached !== undefined) return cached;
  const value = Math.max(...contacts.map(point => projectBedPoint(spec, ...pose.point(...point), BED_SNAPSHOT_PPM).sy)) +
    UPRIGHT_CONTACT_CLEARANCE_M * BED_SNAPSHOT_PPM;
  if (uprightContactCache.size >= 512) uprightContactCache.clear();
  uprightContactCache.set(key, value);
  return value;
}

const effScale = (scale: number, size?: number) => clampDeskPetScale(scale) * clampObjectSize(size);

// Cardboard Peek Box flap hinges and solid walls in the authored GLB.
const BOX_RIM_HEIGHT = 0.76;
const BOX_BODY_HALF_WIDTH = 0.55;
const BOX_BODY_HALF_DEPTH = 0.475;
const propExtras = (p: PlacedProp) => ({
  ...(p.locked ? { locked: true } : {}),
  ...(p.hovering && isBoomboxPropId(p.id) ? { hovering: true } : {}),
  ...(p.size !== undefined ? { size: p.size } : {}),
  ...(p.capColor ? { capColor: p.capColor } : {}),
  ...(p.switchColor ? { switchColor: p.switchColor } : {}),
  ...(p.soundProfile ? { soundProfile: p.soundProfile } : {}),
  ...(p.facing ? { facing: p.facing } : {}),
  ...(p.rotation !== undefined ? { rotation: p.rotation } : {}),
  ...(p.rotationX ? { rotationX: p.rotationX } : {}),
  ...(p.rotationZ ? { rotationZ: p.rotationZ } : {}),
  ...(p.screenOffsetY ? { screenOffsetY: p.screenOffsetY } : {}),
  ...(p.poseX ? { poseX: p.poseX } : {}),
  ...(p.poseY ? { poseY: p.poseY } : {}),
  ...(p.boxClosed ? { boxClosed: true } : {}),
  ...(p.boxLabelText ? { boxLabelText: p.boxLabelText } : {}),
  ...(p.boxLabelColor ? { boxLabelColor: p.boxLabelColor } : {}),
  ...(p.boxTexture ? { boxTexture: p.boxTexture } : {}),
  ...(p.treeDecor ? { treeDecor: p.treeDecor } : {}),
});

export interface PetPropInput extends PetBedInput {
  behaviour: PropBehaviour;
  weight: number;
  locked?: boolean;
  boxClosed?: boolean;
  boxLidY?: number;
  /** Stacked items only: the support's id. `x` is then the item's live centre and `y` the floor line under the support. */
  on?: string;
  /** Stacked items only: screen y of the item's base (on top of the support). */
  baseY?: number;
  /** Supports only: half-width of the flat top in px, and the spans (absolute px) taken by items on it. */
  surfaceHalfW?: number;
  topItems?: readonly { id: string; x1: number; x2: number }[];
  /** Items with a `petSurface` only: her anchor y (state.y) standing on that top, and its half-width in px. */
  petTopY?: number;
  petTopHalfW?: number;
  petTopX?: number;
  petTopBalance?: boolean;
}
/** Shared with bed snapshots: identical camera, scale and floor projection. */
export function propModelSpec(id: string): BedModelSpec {
  const item = getPetItem(id)!;
  return { label: item.displayName, url: getItemManifest(id)?.glb ?? item.glb, widthM: 1,
    floorUnits: 0, rimUnits: 0, baseUnits: .5, innerUnits: .4, frontClipUnits: 0 };
}
export function propBounds(id: string): { min: number[]; max: number[] } {
  const data = getItemManifest(id);
  if (data && data.bboxMin?.length === 3 && data.bboxMax?.length === 3 &&
    [...data.bboxMin, ...data.bboxMax].every(Number.isFinite)) return { min: data.bboxMin, max: data.bboxMax };
  const [w, h, d] = getPetItem(id)?.bounds ?? [1, 1, 1];
  return { min: [-w / 2, 0, -d / 2], max: [w / 2, h, d / 2] };
}
function propPlan(id: string, rotation: number) {
  const { min, max } = propBounds(id);
  const yaw = rotation * Math.PI / 180;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const corners = [min[0], max[0]].flatMap(x => [min[2], max[2]].map(z => [x * cos + z * sin, z * cos - x * sin]));
  return { min, max, corners, near: Math.max(...corners.map(([, z]) => z)),
    width: Math.max(...corners.map(([x]) => x)) - Math.min(...corners.map(([x]) => x)) };
}

function placedPropProjection(id: string, rotation = 0, rotationX = 0, rotationZ = 0) {
  const { min,max } = propBounds(id);
  const corners=modelBox(min as unknown as PlacementPoint,max as unknown as PlacementPoint);
  const pose=placementOrientation(corners,rotation,rotationX,rotationZ);
  const world = corners.map(p=>pose.point(...p));
  return { pose, world, min, max };
}

export function propSnapshotCrop(id: string, rotation = 0, rotationX = 0, rotationZ = 0) {
  const { pose, world, min } = placedPropProjection(id,rotation,rotationX,rotationZ);
  const spec = propModelSpec(id);
  const points = world.map(p=>projectBedPoint(spec,...p,BED_SNAPSHOT_PPM));
  const rawMinX = Math.min(...points.map((p) => p.sx));
  const rawMinY = Math.min(...points.map((p) => p.sy));
  const rawMaxX = Math.max(...points.map((p) => p.sx));
  const rawMaxY = Math.max(...points.map((p) => p.sy));
  let padX = 6;
  let padTop = 6;
  let padBottom = 6;
  if (id.startsWith('workshop-')) {
    const rawW = rawMaxX - rawMinX;
    const rawH = rawMaxY - rawMinY;
    // Extra headroom & side buffer so hops, tilts, wide-open flaps, spins, and squash/stretch never crop
    padX = Math.max(24, Math.ceil(rawW * 0.28));
    padTop = Math.max(36, Math.ceil(rawH * 0.35));
    padBottom = Math.max(14, Math.ceil(rawH * 0.12));
  }
  const minX = Math.floor(rawMinX) - padX;
  const minY = Math.floor(rawMinY) - padTop;
  const maxX = Math.ceil(rawMaxX) + padX;
  const maxY = Math.ceil(rawMaxY) + padBottom;
  const hitLeft = Math.max(0, Math.floor(rawMinX) - minX);
  const hitTop = Math.max(0, Math.floor(rawMinY) - minY);
  const hitW = Math.max(1, Math.ceil(rawMaxX) - Math.floor(rawMinX));
  const hitH = Math.max(1, Math.ceil(rawMaxY) - Math.floor(rawMinY));
  const near = Math.max(...world.map(p => p[2]));
  // The box still controls safe crop/hit padding. A wide canopy, radio blade
  // or chair back isn't a foot: anchor upright assets to their real base.
  const floorSy = pose.tilted ? rawMaxY :
    (measuredUprightFloor(id, rotation, spec, pose) ?? projectBedPoint(spec, 0, min[1], near, BED_SNAPSHOT_PPM).sy);
  return { minX, minY, w: maxX - minX, h: maxY - minY, floorSy, groundLift: pose.groundLift, hitLeft, hitTop, hitW, hitH };
}
export function getPropDimensions(id: string, scale: number, size?: number, rotation = 0, rotationX = 0, rotationZ = 0) {
  const catS = clampDeskPetScale(scale);
  const s = catS * clampObjectSize(size);
  const crop = propSnapshotCrop(id, rotation, rotationX, rotationZ);
  const k = BED_PX_PER_METRE * s / BED_SNAPSHOT_PPM;
  const { min,max,world,pose } = placedPropProjection(id,rotation,rotationX,rotationZ);
  const width=Math.max(...world.map(p=>p[0]))-Math.min(...world.map(p=>p[0]));
  const features = getItemManifest(id)?.features;
  const topY = Number(features?.topY ?? getItemPetSurface(id)?.topY ?? max[1]);
  const floorY = Number(features?.innerFloorY ?? (isBoxPropId(id) ? getItemPetSurface(id)?.topY : undefined) ?? min[1]);
  const perch = getPetItem(id)?.behaviour === 'perch';
  const feet = projectBedPoint(propModelSpec(id),...pose.point(0,perch ? topY : floorY,0),BED_SNAPSHOT_PPM);
  let hitLeft = crop.hitLeft * k;
  let hitTop = crop.hitTop * k;
  let hitW = crop.hitW * k;
  let hitH = crop.hitH * k;
  if (isBoxPropId(id)) {
    // Tighten inward to the solid cardboard box walls rather than wide-open flap tips
    const insetX = hitW * 0.10;
    const insetTop = hitH * 0.12;
    hitLeft += insetX;
    hitW -= insetX * 2;
    hitTop += insetTop;
    hitH -= insetTop;
  }
  return { left: crop.minX * k, top: (crop.minY - crop.floorSy) * k, w: crop.w * k, h: crop.h * k,
    hitLeft, hitTop, hitW, hitH,
    halfW: width * BED_PX_PER_METRE * s / 2,
    innerHalfW: Number(features?.topRadius ?? width / 3) * BED_PX_PER_METRE * s,
    // Her model ground is 16 canvas pixels above the state anchor, exactly as in beds.ts.
    seatShiftX: feet.sx * k,
    feetAboveFloor: (crop.floorSy - feet.sy) * k - 16 * catS };
}
function settleHoveringProp(p: PlacedProp, areas: readonly WorkAreaRect[], scale: number): PlacedProp {
  const list = normalizedWorkAreas(areas);
  const wa = monitorAt(p.x, p.y - 1, list) ?? nearestWorkArea(p.x, p.y, list);
  const d = getPropDimensions(p.id, scale, p.size, p.rotation, p.rotationX, p.rotationZ);
  const left = d.left + d.hitLeft;
  const top = d.top + d.hitTop + (p.screenOffsetY ?? 0);
  const inside = (v: number, lo: number, hi: number) => hi < lo ? Math.round((lo + hi) / 2) :
    Math.round(Math.min(hi, Math.max(lo, v)));
  return { id: p.id, x: inside(p.x, wa.x + 4 - left, wa.x + wa.w - 4 - left - d.hitW),
    y: inside(p.y, wa.y + 4 - top, wa.y + wa.h - 4 - top - d.hitH), ...propExtras(p) };
}

export function setPropHovering(props: readonly PlacedProp[], id: string, enabled: boolean, areas: readonly WorkAreaRect[], scale: number): PlacedProp[] {
  const item = props.find(p => p.id === id);
  if (!item || !isBoomboxPropId(id) || !canMovePlacedProp(props, id) || !!item.hovering === enabled) return [...props];
  const at = layoutProps(props, scale).get(id)!;
  const { on: _on, dx: _dx, hovering: _hover, ...free } = item;
  const next = enabled ? settleHoveringProp({ ...free, hovering: true, x: at.x, y: at.baseY - (item.screenOffsetY ?? 0) }, areas, scale) :
    settlePropOnFloor({ ...free, x: at.x, y: at.baseY }, areas, scale);
  const without = enabled ? removeProp(props, id, areas, scale) : props.filter(p => p.id !== id);
  const remaining = new Map(without.map(p => [p.id, p]));
  return props.map(p => p.id === id ? next : remaining.get(p.id) ?? p);
}

export function settlePropOnFloor(p: PlacedProp, areas: readonly WorkAreaRect[], scale: number): PlacedProp {
  if (p.hovering && isBoomboxPropId(p.id)) return settleHoveringProp(p, areas, scale);
  const pos = settleBedOnFloor(p.x, p.y, areas, getPropDimensions(p.id, scale, p.size, p.rotation,p.rotationX,p.rotationZ) as unknown as Parameters<typeof settleBedOnFloor>[3]);
  return { id: p.id, x: Math.round(pos.x), y: Math.round(pos.y), ...propExtras(p) };
}
export function placeNewProp(id: string, x: number, y: number, facing: -1 | 1, areas: readonly WorkAreaRect[], scale: number, placed: readonly PlacedProp[]): PlacedProp {
  const size = getPetItemSpawnSize(id);
  const starter = size === 1 && getDevItemSizeDefault(id) === undefined ? { id, y } : { id, y, size };
  const d = getPropDimensions(id, scale, size);
  const step = d.halfW + 100 * clampDeskPetScale(scale);
  let best = settlePropOnFloor({ ...starter, x: x + facing * step }, areas, scale);
  for (let i = 0; i < 16; i++) {
    const candidate = settlePropOnFloor({ ...starter, x: x + (i % 2 ? -facing : facing) * step * (1 + Math.floor(i / 2)) }, areas, scale);
    best = candidate;
    if (placed.every((p) => Math.abs(p.y - candidate.y) > 4 || Math.abs(p.x - candidate.x) > getPropDimensions(p.id, scale, p.size, p.rotation,p.rotationX,p.rotationZ).halfW + d.halfW + 8)) break;
  }
  return best;
}
export function toPetPropInputs(props: readonly PlacedProp[], scale: number): PetPropInput[] {
  const stacking = props.some((p) => p.on);
  const layout = stacking ? layoutProps(props, scale) : null;
  return props.filter(p => !p.hovering).map((p) => {
    const item = getPetItem(p.id)!;
    const d = getPropDimensions(p.id, scale, p.size, p.rotation,p.rotationX,p.rotationZ);
    const at = layout?.get(p.id);
    const x = (at ? at.x : p.x) + d.seatShiftX + (p.poseX ?? 0);
    const y = at ? at.floorY : p.y;
    const baseY = (at?.baseY ?? y + (p.screenOffsetY ?? 0)) + (p.poseY ?? 0);
    const out: PetPropInput = { id: p.id, x, y, behaviour: item.behaviour as PropBehaviour, weight: item.weight ?? 1,
      ...(p.boxClosed ? { boxClosed: true } : {}),
      ...(p.locked ? { locked: true } : {}),
      halfW: d.halfW, innerHalfW: d.innerHalfW, feetY: (at?.on ? y + (p.poseY ?? 0) : baseY) - d.feetAboveFloor };
    if (at?.on) { out.on = at.on; out.baseY = baseY; }
    else if (p.screenOffsetY || p.poseY) out.baseY = baseY;
    const petTop = petTopAnchor(p.id, baseY, scale, p.size, p.rotation, p.rotationX, p.rotationZ);
    if (petTop && !p.on) {
      // The perch's I4 feet line is the same measured cap top (features.topY); reuse it so the hand-over never pops.
      out.petTopY = item.behaviour === 'perch' ? out.feetY : petTop.y;
      out.petTopHalfW = petTop.halfW;
      if (petTop.balance) { out.petTopX = (at?.x ?? p.x) + petTop.dx; out.petTopBalance = true; }
    }
    if (isBoxPropId(p.id)) {
      const pixelScale = BED_PX_PER_METRE * effScale(scale, p.size);
      const rim = projectBedPoint(propModelSpec(p.id), 0, BOX_RIM_HEIGHT, 0, BED_SNAPSHOT_PPM);
      const crop = propSnapshotCrop(p.id, p.rotation, p.rotationX, p.rotationZ);
      out.boxLidY = baseY + (rim.sy - crop.floorSy) * pixelScale / BED_SNAPSHOT_PPM + 16 * clampDeskPetScale(scale);
      if (p.boxClosed) {
        const angle = (p.rotation ?? 0) * Math.PI / 180;
        out.petTopY = out.boxLidY;
        out.petTopHalfW = pixelScale * (BOX_BODY_HALF_WIDTH * Math.abs(Math.cos(angle)) + BOX_BODY_HALF_DEPTH * Math.abs(Math.sin(angle)));
      }
    }
    const surface = getItemSurface(p.id);
    if (surface && !p.on) {
      out.surfaceHalfW = surface.halfWidth * BED_PX_PER_METRE * effScale(scale, p.size);
      out.topItems = props.filter((q) => q.on === p.id && layout?.get(q.id)?.on === p.id).map((q) => {
        const half = stackFootprintHalfW(q) * BED_PX_PER_METRE * clampDeskPetScale(scale);
        const qx = layout!.get(q.id)!.x;
        return { id: q.id, x1: qx - half, x2: qx + half };
      });
    }
    return out;
  });
}

/**
 * A dropped pet standing on `id`'s `petSurface` (BRIEF-I5 section 7): her anchor y (`state.y`, whose model ground is
 * 16 canvas px above it, as for beds) for an item whose floor line is `floorY`, and the top's half-width in px.
 */
export function petTopAnchor(id: string, floorY: number, scale: number, size?: number, rotation = 0, rotationX = 0, rotationZ = 0): { y: number; halfW: number; dx: number; balance: boolean } | null {
  const top = getItemPetSurface(id);
  if (!top || Math.abs(rotationX) > .5 || Math.abs(rotationZ) > .5) return null;
  const catS = clampDeskPetScale(scale);
  const s = catS * clampObjectSize(size);
  const k = BED_PX_PER_METRE * s / BED_SNAPSHOT_PPM;
  const pose = placedPropProjection(id,rotation,rotationX,rotationZ).pose;
  const [px, py, pz] = pose.point(top.centerX ?? 0, top.topY, top.centerZ ?? 0);
  const sy = projectBedPoint(propModelSpec(id), px, py, pz, BED_SNAPSHOT_PPM).sy;
  return { y: floorY + (sy - propSnapshotCrop(id, rotation, rotationX, rotationZ).floorSy) * k + 16 * catS,
    halfW: supportHalfSpan(top, rotation * Math.PI / 180) * BED_PX_PER_METRE * s,
    dx: px * BED_PX_PER_METRE * s, balance: !!top.balance };
}

// ---------------------------------------------------------------------------------------------
// Stacking (BRIEF-I5 sections 1-3). Pure functions shared by DeskPetProps, the layer, tests and the sim.
// ---------------------------------------------------------------------------------------------

export interface PropLayout {
  /** Live centre x. */
  x: number;
  /** Screen y the item image stands on (its own floor line, or the support's top for stacked items). */
  baseY: number;
  /** Floor line under the item (the support's floor line for stacked items). */
  floorY: number;
  on?: string;
}

/** Screen px from a support's floor line to where `itemId`'s base sits on its surface (negative = up). */
export function stackedBaseOffset(supportId: string, itemId: string | null, scale: number, supportSize?: number, itemSize?: number, supportRotation = 0, itemRotation = 0): number {
  const surface = getItemSurface(supportId);
  if (!surface) return 0;
  const k = BED_PX_PER_METRE * effScale(scale, supportSize) / BED_SNAPSHOT_PPM;
  // The item's image stands on its front-bottom edge (z = its max z), placed on the support's top centre line.
  const yaw = supportRotation * Math.PI / 180;
  const center = surface.centerX ?? 0;
  const z = -center * Math.sin(yaw) + (itemId ? propPlan(itemId, itemRotation).near * (clampObjectSize(itemSize) / clampObjectSize(supportSize)) : 0);
  const top = projectBedPoint(propModelSpec(supportId), center * Math.cos(yaw), surface.topY, z, BED_SNAPSHOT_PPM).sy;
  return (top - propSnapshotCrop(supportId, supportRotation).floorSy) * k;
}

/** Where every placed item is drawn: stacked items follow their support (one level). */
export function layoutProps(props: readonly PlacedProp[], scale: number): Map<string, PropLayout> {
  const out = new Map<string, PropLayout>();
  for (const p of props) if (!p.on) out.set(p.id, { x: p.x, baseY: p.y + (p.screenOffsetY ?? 0), floorY: p.y });
  for (const p of props) {
    if (!p.on) continue;
    const support = props.find((q) => q.id === p.on && !q.on);
    if (!support) { out.set(p.id, { x: p.x, baseY: p.y + (p.screenOffsetY ?? 0), floorY: p.y }); continue; }
    const supportS = effScale(scale, support.size);
    out.set(p.id, { x: (propSurfaceRect(support, scale)?.center ?? support.x) + (p.dx ?? 0) * supportS, baseY: support.y + (support.screenOffsetY ?? 0) + (p.screenOffsetY ?? 0) + stackedBaseOffset(support.id, p.id, scale, support.size, p.size, support.rotation, p.rotation), floorY: support.y, on: support.id });
  }
  return out;
}

/** The flat top of a placed support in screen px (centre line, z = 0), or null. */
export function propSurfaceRect(support: PlacedProp, scale: number): { id: string; x1: number; x2: number; center: number; y: number } | null {
  const surface = getItemSurface(support.id);
  if (!surface || support.on || support.hovering) return null;
  const theta = (support.rotation ?? 0) * Math.PI / 180;
  const c = Math.abs(Math.cos(theta));
  const s = Math.abs(Math.sin(theta));
  const k = BED_PX_PER_METRE * effScale(scale, support.size);
  const half = (surface.halfDepth === undefined ? surface.halfWidth :
    Math.min(c < 1e-8 ? Infinity : surface.halfWidth / c, s < 1e-8 ? Infinity : surface.halfDepth / s)) * k;
  const center = support.x + (surface.centerX ?? 0) * Math.cos(theta) * k;
  return { id: support.id, x1: center - half, x2: center + half, center, y: support.y + (support.screenOffsetY ?? 0) + stackedBaseOffset(support.id, null, scale, support.size, undefined, support.rotation) };
}

/** Placed supports as landing surfaces for toys (`perch.ts` kind 'prop'). Empty when nothing is placed. */
export function propToySurfaces(props: readonly PlacedProp[], scale: number): Surface[] {
  const out: Surface[] = [];
  for (const p of props) {
    const top = getItemToySupport(p.id);
    if (!top || p.hovering || p.on || Math.abs(p.rotationX ?? 0) > .5 || Math.abs(p.rotationZ ?? 0) > .5) continue;
    const rotation = p.rotation ?? 0;
    const { pose } = placedPropProjection(p.id, rotation);
    const [x,y,z] = pose.point(top.centerX ?? 0, top.topY, top.centerZ ?? 0);
    const s = BED_PX_PER_METRE * effScale(scale, p.size);
    const dx = x * s;
    const half = supportHalfSpan(top, rotation * Math.PI / 180) * s;
    const screenY = (projectBedPoint(propModelSpec(p.id), x, y, z, BED_SNAPSHOT_PPM).sy - propSnapshotCrop(p.id, rotation).floorSy) * s / BED_SNAPSHOT_PPM;
    out.push({ kind: 'prop', propId: p.id, x1: p.x + dx - half, x2: p.x + dx + half, y: p.y + (p.screenOffsetY ?? 0) + screenY, toyFit: true });
  }
  return out;
}

/** Top-band tolerance (px at scale 1) for dropping an item onto a surface. */
export const STACK_DROP_BAND_PX = 30;

/**
 * The surface a dragged item would snap onto if released with its base at (x, y), and the offset it gets
 * (px at scale 1 of the support). `blocked(supportId)` refuses supports a pet is perched on. Null means "the floor".
 */
export function findStackTarget(
  props: readonly PlacedProp[], id: string, x: number, y: number, scale: number,
  blocked: (supportId: string) => boolean = () => false,
): { on: string; dx: number } | null {
  const s = clampDeskPetScale(scale);
  if (!getPetItem(id)?.stackable || props.some((q) => q.on === id)) return null;
  const item = props.find((q) => q.id === id) ?? { id };
  if ('locked' in item && item.locked || 'hovering' in item && item.hovering) return null;
  const half = stackFootprintHalfW(item) * BED_PX_PER_METRE * s;
  let best: { on: string; dx: number; dist: number } | null = null;
  for (const support of props) {
    if (support.id === id || support.on || support.hovering || blocked(support.id)) continue;
    const roomInM = stackSupportRoom(item, support);
    if (roomInM === null) continue;
    const r = propSurfaceRect(support, s)!;
    const supportS = effScale(s, support.size);
    if (Math.abs(y - r.y) > STACK_DROP_BAND_PX * s || x < r.x1 || x > r.x2) continue;
    const room = Math.floor(Math.max(0, roomInM * BED_PX_PER_METRE) + 1e-8);
    const taken = props.filter((q) => q.on === support.id && q.id !== id).map((q) => {
      const combined = (stackFootprintHalfW(q) * BED_PX_PER_METRE * s + half) / supportS;
      const qx = q.dx ?? 0;
      return [qx - combined, qx + combined] as const;
    });
    // Nearest free centre offset to the release point within the top, clear of items already there.
    const want = Math.min(room, Math.max(-room, Math.round((x - r.center) / supportS)));
    const free = [want, ...taken.flatMap(([a, b]) => [Math.floor(a), Math.ceil(b)])]
      .filter((c) => c >= -room - 1e-6 && c <= room + 1e-6 && taken.every(([a, b]) => c <= a + 1e-6 || c >= b - 1e-6))
      .sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];
    if (free === undefined) continue;
    const dist = Math.abs(y - r.y);
    if (!best || dist < best.dist) best = { on: support.id, dx: free, dist };
  }
  return best ? { on: best.on, dx: best.dx } : null;
}

/** Detects a table/chair under a drag that cannot support this orientation or scale. */
export function tooSmallStackTarget(props: readonly PlacedProp[], id: string, x: number, y: number, scale: number): string | null {
  const item = props.find(p => p.id === id);
  if (!item || item.hovering || !getPetItem(id)?.stackable) return null;
  return props.find(support => {
    if (support.id === id) return false;
    const rect = propSurfaceRect(support, scale);
    return !!rect && x >= rect.x1 && x <= rect.x2 && Math.abs(y - rect.y) <= STACK_DROP_BAND_PX * clampDeskPetScale(scale)
      && stackSupportRoom(item, support) === null;
  })?.id ?? null;
}

/** Writes a stacked item's live x/y (support x + dx * scale * supportSize, support floor line) so it lands right below if ever unstacked. */
export function syncStacked(props: readonly PlacedProp[], scale: number): PlacedProp[] {
  if (!props.some((p) => p.on)) return [...props];
  const layout = layoutProps(props, scale);
  return props.map((p) => {
    if (!p.on) return p;
    const at = layout.get(p.id)!;
    return at.on ? { ...p, x: Math.round(at.x), y: Math.round(at.floorY) } : { id: p.id, x: p.x, y: p.y, ...propExtras(p) };
  });
}

/** Keeps floor items on a floor that exists (except the one being dragged) and stacked items on their support. */
export function settleProps(props: readonly PlacedProp[], areas: readonly WorkAreaRect[], scale: number, draggingId: string | null = null): PlacedProp[] {
  const settled = props.map((p) => p.id === draggingId || p.on ? p : settlePropOnFloor(p, areas, scale));
  return syncStacked(settled, scale);
}

/** Releases a dragged item (its base at its x/y): snapped onto a surface top if over one, else settled on the floor. */
export function dropProp(
  props: readonly PlacedProp[], id: string, areas: readonly WorkAreaRect[], scale: number,
  blocked: (supportId: string) => boolean = () => false,
): PlacedProp[] {
  const p = props.find((q) => q.id === id);
  if (!p) return [...props];
  const target = p.on ? null : findStackTarget(props, id, p.x, p.y, scale, blocked);
  const next = props.map((q) => {
    if (q.id !== id || q.on) return q;
    if (target) return { id, x: q.x, y: q.y, on: target.on, dx: target.dx, ...propExtras(q) };
    return settlePropOnFloor(q, areas, scale);
  });
  return settleProps(next, areas, scale);
}

/** Picking up a stacked item frees it at its drawn position (x, base line) so it does not jump under the pointer. */
export function liftProp(props: readonly PlacedProp[], id: string, scale: number): PlacedProp[] {
  const at = layoutProps(props, scale).get(id);
  return props.map((p) => p.id === id && p.on && at ? { id, x: at.x, y: at.baseY, ...propExtras(p) } : p);
}

/** Floor spot beside a support for an item coming off it (`dir` = side), kept inside that screen. */
function besideSupport(support: PlacedProp, item: PlacedProp, dir: -1 | 1, areas: readonly WorkAreaRect[], scale: number, extra = 0): PlacedProp {
  const s = clampDeskPetScale(scale);
  const x = support.x + dir * (getPropDimensions(support.id, s, support.size, support.rotation).halfW + getPropDimensions(item.id, s, item.size, item.rotation).halfW + 10 * s + extra);
  return settlePropOnFloor({ id: item.id, x, y: support.y, ...propExtras(item) }, areas, s);
}

/** Put a support away: items on it drop to the floor beside it (their own side; centred ones alternate). */
export function removeProp(props: readonly PlacedProp[], id: string, areas: readonly WorkAreaRect[], scale: number): PlacedProp[] {
  const support = props.find((p) => p.id === id);
  let n = 0;
  return props.filter((p) => p.id !== id).map((p) => {
    if (p.on !== id || !support) return p;
    const dir: -1 | 1 = (p.dx ?? 0) > 0 || ((p.dx ?? 0) === 0 && n % 2 === 1) ? 1 : -1;
    return besideSupport(support, p, dir, areas, scale, 40 * clampDeskPetScale(scale) * Math.floor(n++ / 2));
  });
}

/** A pin protects an item and prevents moving a support out from under a pinned child. */
export function canMovePlacedProp(props: readonly PlacedProp[], id: string): boolean {
  return !props.some(p => p.locked && (p.id === id || p.on === id));
}

/** Small owner-directed slide that never tips, crosses a neighbour, or leaves the top. */
export function nudgeStackedProp(props: readonly PlacedProp[], id: string, dir: -1 | 1, scale: number): PlacedProp[] | null {
  const item = props.find(p => p.id === id);
  const support = item?.on ? props.find(p => p.id === item.on && !p.on) : undefined;
  if (!item || !support || !canMovePlacedProp(props, id)) return null;
  const room = stackSupportRoom(item, support);
  if (room === null) return null;
  const supportSize = clampObjectSize(support.size);
  const oldDx = item.dx ?? 0;
  const maxOffset = Math.floor(room * BED_PX_PER_METRE + 1e-8);
  const nextDx = Math.max(-maxOffset, Math.min(maxOffset, oldDx + dir * Math.max(1, Math.min(8, Math.round(5 / supportSize)))));
  if (Math.abs(nextDx - oldDx) < 2) return null;
  if (props.some(p => {
    if (p.id === id || p.on !== support.id) return false;
    const pad = (stackFootprintHalfW(item) + stackFootprintHalfW(p)) * BED_PX_PER_METRE / supportSize;
    return (p.dx ?? 0) > Math.min(oldDx, nextDx) - pad + 1e-6 && (p.dx ?? 0) < Math.max(oldDx, nextDx) + pad - 1e-6;
  })) return null;
  return syncStacked(props.map(p => p.id === id ? { ...p, dx: nextDx } : p), scale);
}

/** A pet knocked a stacked item off: it lands on the floor on the far side (`dir`) and stays a floor item. */
export function knockOffProp(props: readonly PlacedProp[], id: string, dir: -1 | 1, areas: readonly WorkAreaRect[], scale: number): PlacedProp[] {
  const item = props.find((p) => p.id === id);
  const support = item?.on ? props.find((p) => p.id === item.on) : undefined;
  if (!item || item.locked || !support) return [...props];
  const candidate = besideSupport(support, item, dir, areas, scale);
  const half = getPropDimensions(id, scale, item.size, item.rotation, item.rotationX, item.rotationZ).halfW;
  const room = props.every((p) => p.id === id || p.on || Math.abs(candidate.y - p.y) > 1 ||
    Math.abs(candidate.x - p.x) >= half + getPropDimensions(p.id, scale, p.size, p.rotation, p.rotationX, p.rotationZ).halfW);
  return room ? props.map((p) => p.id === id ? candidate : p) : [...props];
}

/** Every placed item is on the floor of a screen or on a placed, unstacked surface (sim / test invariant). */
export function propsAreGrounded(props: readonly PlacedProp[], areas: readonly WorkAreaRect[]): boolean {
  const norm = normalizedWorkAreas(areas);
  return props.every((p) => {
    if (p.hovering && isBoomboxPropId(p.id)) return !p.on && Number.isFinite(p.x) && Number.isFinite(p.y);
    if (p.on) return props.some((q) => q.id === p.on && !q.on && !!getItemSurface(q.id));
    const wa = monitorAt(p.x, p.y - 1, norm) ?? nearestWorkArea(p.x, p.y, norm);
    return Math.abs(p.y - (wa.y + wa.h)) <= 1;
  });
}
