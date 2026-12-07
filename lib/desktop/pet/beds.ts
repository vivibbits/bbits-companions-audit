import { modelBox, placementAngleKey, placementOrientation, type PlacementPoint } from './placementOrientation';
import { monitorAt, nearestWorkArea, normalizedWorkAreas, type WorkAreaRect } from './perch';
import { clampDeskPetScale, clampObjectSize, DEFAULT_DESK_PET_SCALE, hasDevRoomBed, sanitizeBeds, bedInstanceId, type BedKind, type PlacedBed } from './settings';

export { sanitizeBeds, bedInstanceId };
export type { BedKind, PlacedBed };
export const BED_KINDS: readonly BedKind[] = Object.freeze([...(hasDevRoomBed ? ['unity-room-bed'] : []), 'paw', 'tray', 'unity-pet-bed'] as BedKind[]);

export interface BedModelSpec {
  label: string;
  url: string;
  /** Real width of the bed next to the cat (model metres; the cat is ~1.1 m tall, ~1.2 m wide curled up). */
  widthM: number;
  /** Heights and radii below are fractions of the 1-unit source model (measured in Blender). */
  floorUnits: number;
  rimUnits: number;
  /** Radius of the bottom edge (rounded bases are narrower than the rim); sets where it meets the floor. */
  baseUnits: number;
  innerUnits: number;
  /** Geometry nearer the viewer than this (model units) is the front lip drawn over her. */
  frontClipUnits: number;
  /** Half-depth in normalized model units; defaults to .5. */
  halfDepthUnits?: number;
  /** Render a low front edge only when it should occlude a settled companion. */
  frontLip?: boolean;
  /** Bounds from the actual mesh, for furniture that does not fit the circular pet-bed projection. */
  rectangular?: boolean;
  nestleM?: number;
  /** Keep the screen scale fixed, but allow a longer lens for oversized furniture. */
  view?: { distanceM: number; pitchDeg: number };
  /** Nearest real foot, in normalized X/Y/Z, rather than an empty bounding-box corner. */
  floorContacts?: readonly (readonly [number, number, number])[];
  contactShadow?: boolean;
}

export const BED_SPECS: Readonly<Record<BedKind, BedModelSpec>> = Object.freeze({
  paw: {
    label: 'Paw bed',
    url: '/pets/little-vivi/beds/PawBed.glb',
    widthM: 1.8,
    floorUnits: 0.2,
    rimUnits: 0.3,
    baseUnits: 0.44,
    innerUnits: 0.3,
    frontClipUnits: 0.31,
  },
  tray: {
    label: 'Wooden bed',
    url: '/pets/little-vivi/beds/TrayBed.glb',
    widthM: 1.6,
    floorUnits: 0.204,
    rimUnits: 0.248,
    baseUnits: 0.5,
    innerUnits: 0.44,
    frontClipUnits: 0.43,
  },
  'unity-pet-bed': {
    label: 'Unity Garden pet bed',
    url: '/pets/little-vivi/beds/UnityPetBed.glb',
    widthM: 1.86,
    floorUnits: 0.2474,
    rimUnits: 0.34,
    baseUnits: 0.46,
    innerUnits: 0.30,
    frontClipUnits: 0.34,
    halfDepthUnits: 0.512016,
  },
  'unity-room-bed': {
    label: 'Ash Bed',
    url: '/pets/dev-furniture/UnityAshBed.glb',
    widthM: 2.56,
    floorUnits: 0.302,
    rimUnits: 0.58685,
    baseUnits: 0.5,
    innerUnits: 0.29,
    frontClipUnits: 0.43,
    halfDepthUnits: 0.36425,
    frontLip: false,
    rectangular: true,
    nestleM: 0.015,
    view: { distanceM: 9, pitchDeg: 25 },
    floorContacts: [[.378, .002, .333], [-.487, .002, .143], [.484, .002, -.13], [-.391, .002, -.302]],
    contactShadow: true,
  },
});

/** Same px-per-metre as the cat renderer (28° camera at 3.05 m into a 240 px canvas). */
export const BED_PX_PER_METRE = 240 / (2 * 3.05 * Math.tan((14 * Math.PI) / 180));
/** The beds are seen from a little above so you can see into them (the cat camera is nearly level). */
export const BED_VIEW_PITCH_DEG = 16;
export const BED_CAMERA_DISTANCE_M = 3.05;
export const BED_FOV_DEG = 28;

/** Projected bed geometry relative to the bed's floor point, in screen px at the given scale. */
export interface BedDimensions {
  kind: BedKind;
  scale: number;
  /** Image rect relative to (bed.x, bed.y): left/top are negative offsets. */
  left: number;
  top: number;
  w: number;
  h: number;
  /** Half-width of the visible bed (hit area / footprint). */
  halfW: number;
  /** Half-width of the inside where she can lie. */
  innerHalfW: number;
  /** How far above the floor line her feet go when she is in the bed. */
  feetAboveFloor: number;
  seatShiftX: number;
}

export function bedView(spec: BedModelSpec) {
  const distanceM = spec.view?.distanceM ?? BED_CAMERA_DISTANCE_M;
  const pitch = (spec.view?.pitchDeg ?? BED_VIEW_PITCH_DEG) * Math.PI / 180;
  const fovDeg = 2 * Math.atan(Math.tan(BED_FOV_DEG * Math.PI / 360) * BED_CAMERA_DISTANCE_M / distanceM) * 180 / Math.PI;
  return { distanceM, pitch, fovDeg };
}

interface CameraModel {
  cy: number;
  cz: number;
  fy: number;
  fz: number;
  uy: number;
  uz: number;
  targetY: number;
  distanceM: number;
}

function cameraFor(spec: BedModelSpec): CameraModel {
  const { pitch, distanceM } = bedView(spec);
  const targetY = spec.floorUnits * spec.widthM;
  return {
    cy: targetY + distanceM * Math.sin(pitch),
    cz: distanceM * Math.cos(pitch),
    fy: -Math.sin(pitch),
    fz: -Math.cos(pitch),
    uy: Math.cos(pitch),
    uz: -Math.sin(pitch),
    targetY,
    distanceM,
  };
}

/** Screen offset (px per metre `ppm`) of a model-space point from the camera target, y down. */
export function projectBedPoint(spec: BedModelSpec, x: number, y: number, z: number, ppm: number): { sx: number; sy: number } {
  const cam = cameraFor(spec);
  const dy = y - cam.cy;
  const dz = z - cam.cz;
  const zc = dy * cam.fy + dz * cam.fz;
  const yc = dy * cam.uy + dz * cam.uz;
  const k = (ppm * cam.distanceM) / zc;
  return { sx: x * k, sy: -yc * k };
}

/** Bounding box (target-relative px at `ppm`) of the bed's rim and base circles, plus key points. */
export function bedProjectedBounds(spec: BedModelSpec, ppm: number, rotation = 0, rotationX = 0, rotationZ = 0) {
  const r = .5 * spec.widthM;
  const rBase = spec.baseUnits * spec.widthM;
  const rimY = spec.rimUnits * spec.widthM;
  const depthRatio = 2 * (spec.halfDepthUnits ?? .5);
  const halfDepth = depthRatio * r;
  const bounds: PlacementPoint[] = spec.rectangular
    ? modelBox([-r,0,-halfDepth],[r,rimY,halfDepth]) : [];
  if (!spec.rectangular) for (let i=0;i<48;i++) {
    const a=i/48*Math.PI*2;
    for (const [y,rr] of [[0,rBase],[rimY,r]] as const) bounds.push([Math.cos(a)*rr,y,Math.sin(a)*rr*depthRatio]);
  }
  const pose=placementOrientation(bounds,rotation,rotationX,rotationZ);
  const projectWorld = (x: number, y: number, z: number) => projectBedPoint(spec,...pose.point(x,y,z),ppm);
  const points=bounds.map(p=>projectWorld(...p));
  const minX=Math.min(...points.map(p=>p.sx)), maxX=Math.max(...points.map(p=>p.sx));
  const minY=Math.min(...points.map(p=>p.sy)), maxY=Math.max(...points.map(p=>p.sy));
  const feet=projectWorld(0,spec.floorUnits*spec.widthM,0);
  const floorSy = !pose.tilted && spec.floorContacts?.length
    ? Math.max(...spec.floorContacts.map(([x,y,z]) => projectWorld(x * spec.widthM, y * spec.widthM, z * spec.widthM).sy))
    : maxY;
  return { minX, maxX, minY, maxY, feetSy: feet.sy, feetSx: feet.sx, floorSy, groundLift: pose.groundLift };
}

/** Render resolution of the bed images (px per model metre); crisp at 2x DPI and the largest cat size. */
export const BED_SNAPSHOT_PPM = 420;
/**
 * The cat canvas is anchored 16 canvas px below where her model's ground point projects
 * (anchor row 224 of 240; ground at row 208), so her feet sit that much above `state.y`.
 */
const CAT_ANCHOR_BELOW_GROUND_CANVAS_PX = 16;
/** She sinks a little into the cushion (and the beds are seen from higher than she is). */
const BED_NESTLE_M = 0.06;

/** The bed image crop at `BED_SNAPSHOT_PPM`, in target-relative px (shared by renderer and layout). */
export function bedSnapshotCrop(kind: BedKind, rotation = 0, rotationX = 0, rotationZ = 0) {
  const b = bedProjectedBounds(BED_SPECS[kind], BED_SNAPSHOT_PPM, rotation, rotationX, rotationZ);
  const pad = 6;
  const minX = Math.floor(b.minX) - pad;
  const minY = Math.floor(b.minY) - pad;
  return {
    minX,
    minY,
    w: Math.ceil(b.maxX) + pad - minX,
    h: Math.ceil(b.maxY) + pad - minY,
    /** The front of the base: this row stands on the floor line. */
    floorSy: b.floorSy,
    feetSy: b.feetSy,
    feetSx: b.feetSx,
    groundLift: b.groundLift,
    halfW: (b.maxX - b.minX) / 2,
  };
}

const dimsCache = new Map<string, BedDimensions>();

export function getBedDimensions(kind: BedKind, scale: number = DEFAULT_DESK_PET_SCALE, size: number = 1, rotation = 0, rotationX = 0, rotationZ = 0): BedDimensions {
  const catS = clampDeskPetScale(scale);
  const s = catS * clampObjectSize(size);
  const key = `${kind}:${catS}:${s}:${placementAngleKey(rotation,rotationX,rotationZ)}`;
  const hit = dimsCache.get(key);
  if (hit) return hit;
  const spec = BED_SPECS[kind];
  const ppm = BED_PX_PER_METRE * s;
  const crop = bedSnapshotCrop(kind, rotation, rotationX, rotationZ);
  const k = ppm / BED_SNAPSHOT_PPM;
  const dims: BedDimensions = {
    kind,
    scale: s,
    left: crop.minX * k,
    top: (crop.minY - crop.floorSy) * k,
    w: crop.w * k,
    h: crop.h * k,
    halfW: crop.halfW * k,
    innerHalfW: spec.innerUnits * spec.widthM * ppm,
    seatShiftX: crop.feetSx * k,
    feetAboveFloor: (crop.floorSy - crop.feetSy) * k - CAT_ANCHOR_BELOW_GROUND_CANVAS_PX * catS - (spec.nestleM ?? BED_NESTLE_M) * ppm,
  };
  if (dimsCache.size >= 256) dimsCache.delete(dimsCache.keys().next().value!);
  dimsCache.set(key, dims);
  return dims;
}

/** Puts a dropped bed on the floor of the screen it was dropped on, fully inside that screen. */
export function settleBedOnFloor(
  x: number,
  y: number,
  workAreas: readonly WorkAreaRect[],
  dims: BedDimensions,
): { x: number; y: number } {
  const areas = normalizedWorkAreas(workAreas);
  const wa = monitorAt(x, y - 1, areas) ?? nearestWorkArea(x, y, areas);
  const minX = wa.x + dims.halfW + 4;
  const maxX = wa.x + wa.w - dims.halfW - 4;
  return {
    x: maxX < minX ? wa.x + wa.w / 2 : Math.min(maxX, Math.max(minX, x)),
    y: wa.y + wa.h,
  };
}

/** Bed snapshot handed to the brain each frame. */
export interface PetBedInput {
  id: string;
  /** Centre x and floor line y. */
  x: number;
  y: number;
  halfW: number;
  innerHalfW: number;
  /** Absolute y of her feet when she is in it. */
  feetY: number;
}

export function canUseBedSurface(bed: Pick<PlacedBed, 'rotationX' | 'rotationZ'>): boolean {
  // A bed turned into a wall or upside down is a decoration, not a sleep surface.
  return Math.cos((bed.rotationX ?? 0) * Math.PI / 180) * Math.cos((bed.rotationZ ?? 0) * Math.PI / 180) >= .6;
}

export function toPetBedInputs(beds: readonly PlacedBed[], scale: number): PetBedInput[] {
  return beds.filter(canUseBedSurface).map((b) => {
    const d = getBedDimensions(b.kind, scale, b.size, b.rotation, b.rotationX, b.rotationZ);
    return { id: bedInstanceId(b), x: b.x + d.seatShiftX + (b.poseX ?? 0), y: b.y, halfW: d.halfW, innerHalfW: d.innerHalfW,
      feetY: b.y + (b.screenOffsetY ?? 0) - d.feetAboveFloor + (b.poseY ?? 0) };
  });
}

let bedCopyCounter = 0;

/** Allocate without renaming older copies or reusing a removed suffix in this session. */
function newBedCopyId(kind: BedKind, beds: readonly PlacedBed[]): string | undefined {
  if (!beds.some(bed => bed.kind === kind)) return undefined;
  let id: string;
  do { id = kind + ':' + ++bedCopyCounter; } while (beds.some(bed => bedInstanceId(bed) === id));
  return id;
}

/** Where a newly placed bed goes: beside her on her floor, using a vacant slot if available. */
export function placeNewBed(
  kind: BedKind,
  catX: number,
  catY: number,
  facing: -1 | 1,
  workAreas: readonly WorkAreaRect[],
  scale: number,
  existing: readonly PlacedBed[] = [],
  size: number = 1,
): PlacedBed {
  const dims = getBedDimensions(kind, scale, size);
  const areas = normalizedWorkAreas(workAreas);
  const wa = monitorAt(catX, catY - 1, areas) ?? nearestWorkArea(catX, catY, areas);
  const gap = dims.halfW + 90 * clampDeskPetScale(scale);
  const roomRight = wa.x + wa.w - catX;
  const roomLeft = catX - wa.x;
  const dir = facing === 1 ? (roomRight > gap + dims.halfW ? 1 : -1) : roomLeft > gap + dims.halfW ? -1 : 1;
  const preferred = catX + dir * gap;
  const floor = wa.y + wa.h;
  const pos = settleBedOnFloor(preferred, floor, areas, dims);
  // Each existing bed excludes an interval of valid centers. Test the preferred
  // point, the edges and the sides of those intervals; if a slot exists these
  // candidates always include the nearest valid center.
  const minX = Math.ceil(wa.x + Math.max(dims.halfW, -dims.left) + 4);
  const maxX = Math.floor(wa.x + wa.w - Math.max(dims.halfW, dims.left + dims.w) - 4);
  const blocks = existing.filter(bed => Math.abs(bed.y - floor) < 2).map(bed => {
    const other = getBedDimensions(bed.kind, scale, bed.size, bed.rotation, bed.rotationX, bed.rotationZ);
    const gapPx = 8;
    return {
      left: bed.x + other.left - (dims.left + dims.w) - gapPx,
      right: bed.x + other.left + other.w - dims.left + gapPx,
    };
  });
  const candidates = [Math.round(pos.x), minX, maxX, ...blocks.flatMap(b => [Math.floor(b.left), Math.ceil(b.right)])];
  const free = candidates.filter(x => x >= minX && x <= maxX && !blocks.some(b => x > b.left && x < b.right));
  const clearOfPet = free.filter(x => Math.abs(x - catX) > dims.halfW);
  const picked = (clearOfPet.length ? clearOfPet : free).sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred))[0];
  const id = newBedCopyId(kind, existing);
  return { kind, ...(id ? { id } : {}), x: picked ?? Math.round(pos.x), y: Math.round(floor), ...(size === 1 ? {} : { size }) };
}
