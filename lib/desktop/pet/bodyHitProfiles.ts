/** Shared, inexpensive screen-space pickup profiles. Each row is [top, bottom,
 * left, right] as percentages of the existing render hit envelope. The DOM
 * clips pointer events and Windows receives the same solid row rectangles.
 * Visuals, simulation/placement bounds, and the native drag shield stay separate.
 */
type HitBand = readonly [top: number, bottom: number, left: number, right: number];
type Box = { left: number; top: number; width: number; height: number };
const profiles = {
  'pet-vivi': [[15,31,30,73],[31,56,20,80],[56,77,28,72],[77,96,36,64]],
  'pet-doro': [[13,32,32,73],[32,61,24,79],[61,83,26,75],[83,96,36,65]],
  'pet-jingjing': [[20,39,31,70],[39,62,25,75],[62,80,32,69],[80,97,39,63]],
  'pet-gugugaga': [[27,45,34,66],[45,77,28,72],[77,96,35,65]],
  'pet-creator': [[17,39,30,70],[39,67,25,75],[67,96,34,66]],
  'pet-rest': [[44,61,30,68],[61,84,22,79],[84,98,27,73]],
  'pet-seated': [[30,45,33,68],[45,68,25,75],[68,96,30,70]],
  'bed-rim': [[15,31,23,76],[31,79,10,90],[79,94,17,83]],
  'bed-room': [[9,22,27,79],[22,75,12,88],[75,93,19,79]],
  'toy-round': [[12,25,27,73],[25,75,14,86],[75,89,28,72]],
  'toy-treat': [[23,38,19,77],[38,65,12,88],[65,79,20,80]],
  'toy-wand': [[13,34,29,73],[34,71,33,68],[71,91,34,65]],
  'toy-other': [[14,83,14,86]],
  'prop-solid': [[11,27,17,83],[27,80,11,89],[80,93,16,84]],
  'prop-tall': [[8,28,27,73],[28,62,20,80],[62,93,17,83]],
  'prop-cone': [[12,31,42,59],[31,57,34,67],[57,78,24,77],[78,94,14,86]],
  'prop-tree': [[11,27,42,59],[27,45,34,67],[45,65,24,77],[65,84,13,87],[84,95,29,72]],
  'prop-mailbox': [[38,48,42,64],[48,61,32,72],[61,91,28,78],[91,98,27,77]],
  'prop-box': [[18,84,12,88],[84,96,18,82]],
  'prop-front': [[7,78,13,87],[78,89,23,77]],
  // The horizontal crosspiece and pillars are solid; through the arch is not.
  'prop-arch': [[11,24,24,76],[24,36,15,85],[36,84,12,26],[36,84,74,88],[84,92,11,28],[84,92,72,89]],
} as const satisfies Record<string, readonly HitBand[]>;

export type BodyHitShape = keyof typeof profiles;

function bandsOf(shape: string | undefined): readonly HitBand[] | undefined {
  return shape && Object.prototype.hasOwnProperty.call(profiles, shape) ? profiles[shape as BodyHitShape] : undefined;
}

/** One CSS shape and one set of native rectangles, both derived from the bands.
 * The rectangles are walked clockwise; the double-traced links have zero width.
 */
function clipFor(shape: BodyHitShape): string {
  const bands = profiles[shape];
  const [top, , left] = bands[0];
  const start = `${left}% ${top}%`;
  return 'polygon(' + [start, ...bands.flatMap(([y1,y2,x1,x2]) => {
    const entry = `${x1}% ${y1}%`;
    return [entry, `${x2}% ${y1}%`, `${x2}% ${y2}%`, `${x1}% ${y2}%`, entry, start];
  })].join(',') + ')';
}

const clips = Object.fromEntries(Object.keys(profiles).map((shape) => [shape, clipFor(shape as BodyHitShape)])) as Record<BodyHitShape, string>;

export function bodyHitProps<T extends Record<string, string | number | undefined>>(shape: BodyHitShape, style?: T) {
  return { 'data-desktop-hit-shape': shape, style: { ...style, clipPath: clips[shape] } };
}

export function updateBodyHitShape(node: HTMLElement, shape: BodyHitShape): void {
  if (node.dataset.desktopHitShape === shape) return;
  node.dataset.desktopHitShape = shape;
  node.style.clipPath = clips[shape];
}

export function bodyHitRects(box: Box, shape?: string) {
  const bands = bandsOf(shape);
  if (!bands) return [{ x: box.left, y: box.top, w: box.width, h: box.height }];
  return bands.map(([y1,y2,x1,x2]) => ({
    x: box.left + box.width * x1 / 100,
    y: box.top + box.height * y1 / 100,
    w: box.width * (x2-x1) / 100,
    h: box.height * (y2-y1) / 100,
  }));
}

export function petBodyHitShape(kind: string, clip?: string, seated?: boolean): BodyHitShape {
  if (clip === 'sleep' || clip === 'lie_down' || clip === 'flop') return 'pet-rest';
  if (seated || clip === 'sit_down') return 'pet-seated';
  if (kind === 'little-vivi') return 'pet-vivi';
  if (kind === 'doro') return 'pet-doro';
  if (kind === 'creator-lifequest-jingjing') return 'pet-jingjing';
  if (kind === 'creator-lifequest-gugugaga') return 'pet-gugugaga';
  return 'pet-creator';
}

export function petMenuAnchor(shape: BodyHitShape): { x: number; y: number } {
  const [top, bottom, , right] = profiles[shape][0];
  return { x: right / 100, y: (top + (bottom - top) * 0.58) / 100 };
}

export function propBodyHitShape(id: string, tipped: boolean): BodyHitShape {
  // Tilting changes which parts are visible; use a conservative core rather
  // than assuming the point of a rotated cone or tree is still at the top.
  if (tipped) return 'prop-solid';
  if (/xmas_tree|evergreen/.test(id)) return 'prop-tree';
  if (/traffic_cone/.test(id)) return 'prop-cone';
  if (/peek_box|cardboard_box/.test(id)) return 'prop-box';
  if (/photo-arch/.test(id)) return 'prop-arch';
  if (/chair|cat_tree|floor_lamp/.test(id)) return 'prop-tall';
  return 'prop-solid';
}

export function toyBodyHitShape(kind: string, itemId?: string | null): BodyHitShape {
  if (kind === 'feather') return 'toy-wand';
  if (kind === 'treat') return 'toy-treat';
  return !itemId || /yarn|ball/.test(itemId) ? 'toy-round' : 'toy-other';
}
