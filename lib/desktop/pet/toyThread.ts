export type ThreadPoint = { x: number; y: number };
type ThreadNode = ThreadPoint & { previousX: number; previousY: number };
export type ToyThread = { nodes: ThreadNode[]; length: number };

const SEGMENTS = 9;

/** Small Verlet chain in desktop coordinates so the free end lags behind the moving toy. */
export function stepToyThread(
  thread: ToyThread | null,
  pin: ThreadPoint,
  length: number,
  dt: number,
  floor: number,
): ToyThread {
  const spacing = length / SEGMENTS;
  const lastPin = thread?.nodes[0];
  if (!thread || thread.length !== length || !lastPin ||
      Math.hypot(pin.x - lastPin.x, pin.y - lastPin.y) > length * 2) {
    const hang = Math.min(length, Math.max(0, floor - pin.y)) / length;
    thread = {
      length,
      nodes: Array.from({ length: SEGMENTS + 1 }, (_, index) => {
        const x = pin.x + index * spacing * Math.sqrt(1 - hang * hang);
        const y = pin.y + index * spacing * hang;
        return { x, y, previousX: x, previousY: y };
      }),
    };
  }

  const nodes = thread.nodes;
  const steps = Math.max(1, Math.ceil(dt * 120));
  const seconds = dt / steps;
  const startX = nodes[0].x;
  const startY = nodes[0].y;
  for (let step = 1; step <= steps; step++) {
    nodes[0].x = startX + (pin.x - startX) * step / steps;
    nodes[0].y = startY + (pin.y - startY) * step / steps;
    for (let i = 1; i <= SEGMENTS; i++) {
      const node = nodes[i];
      const damping = node.y >= floor - .1 ? .68 : .965;
      const x = node.x;
      const y = node.y;
      node.x += (x - node.previousX) * damping;
      node.y += (y - node.previousY) * damping + 1150 * seconds * seconds;
      node.previousX = x;
      node.previousY = y;
    }
    for (let iteration = 0; iteration < 9; iteration++) {
      for (let i = 1; i <= SEGMENTS; i++) {
        const a = nodes[i - 1];
        const b = nodes[i];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy);
        if (distance < .001) continue;
        const correction = (distance - spacing) / distance * (i === 1 ? 1 : .5);
        const x = dx * correction;
        const y = dy * correction;
        if (i > 1) {
          a.x += x;
          a.y += y;
        }
        b.x -= x;
        b.y -= y;
      }
      for (let i = 1; i <= SEGMENTS; i++) nodes[i].y = Math.min(nodes[i].y, floor);
    }
  }
  return thread;
}
