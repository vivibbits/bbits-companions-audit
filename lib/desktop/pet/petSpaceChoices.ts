type Position = { x: number; y: number };

export type SpacePeer = Position & {
  hitW: number;
  hitH: number;
  mode: string;
  propId?: string | null;
  ambientDestination?: Position;
};

export type PetFootprint = { hitW: number; hitH: number };

/** Previous-frame allocation: give each available pet a turn at an empty item
 * before giving any pet a second one. No lease is acquired until a visit starts. */
export function distributeEmptyProps(
  props: readonly (Position & { id: string })[],
  pets: readonly (Position & { id: string })[],
): ReadonlyMap<string, string> {
  const assignment = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const prop of props) {
    let best: typeof pets[number] | undefined;
    let bestCount = Infinity;
    let bestDistance = Infinity;
    for (const pet of pets) {
      const count = counts.get(pet.id) ?? 0;
      const distance = (pet.x - prop.x) ** 2 + (pet.y - prop.y) ** 2;
      if (count < bestCount || (count === bestCount && distance < bestDistance)) {
        best = pet;
        bestCount = count;
        bestDistance = distance;
      }
    }
    if (best) {
      counts.set(best.id, bestCount + 1);
      assignment.set(prop.id, best.id);
    }
  }
  return assignment;
}

export function ambientCrowding(point: Position, self: PetFootprint, peers: readonly SpacePeer[]): number {
  let crowding = 0;
  for (const peer of peers) {
    if (peer.mode === 'hidden' || peer.mode === 'held') continue;
    const padX = (self.hitW + peer.hitW) * 0.8;
    const padY = (self.hitH + peer.hitH) * 0.35;
    if (padX <= 0 || padY <= 0) continue;
    const proximity = (spot: Position) => Math.max(0, 1 - Math.abs(spot.x - point.x) / padX)
      * Math.max(0, 1 - Math.abs(spot.y - point.y) / padY);
    // Count each peer once. One already en route discourages a second pet taking that spot.
    crowding += Math.max(proximity(peer), peer.ambientDestination ? proximity(peer.ambientDestination) : 0);
  }
  return crowding;
}

export function chooseAmbientX(preferredX: number, minX: number, maxX: number, y: number, self: PetFootprint, peers: readonly SpacePeer[]): number {
  if (maxX < minX) return (minX + maxX) / 2;
  const original = Math.max(minX, Math.min(maxX, preferredX));
  let best = original;
  let lowestCrowding = ambientCrowding({ x: original, y }, self, peers);
  if (lowestCrowding === 0 || maxX <= minX) return best;
  const points = [minX, maxX, (minX + maxX) / 2];
  const clamp = (x: number) => Math.min(maxX, Math.max(minX, x));
  for (const peer of peers) {
    const buffer = (self.hitW + peer.hitW) * 0.8 + 1;
    points.push(clamp(peer.x - buffer), clamp(peer.x + buffer));
    if (peer.ambientDestination) {
      points.push(clamp(peer.ambientDestination.x - buffer), clamp(peer.ambientDestination.x + buffer));
    }
  }
  for (const x of points) {
    const cost = ambientCrowding({ x, y }, self, peers);
    if (cost < lowestCrowding || (cost === lowestCrowding && Math.abs(x - original) < Math.abs(best - original))) {
      lowestCrowding = cost;
      best = x;
    }
  }
  return best;
}

export function chooseAmbientProp<T extends Position & { id: string; weight: number; feetY: number }>(
  props: readonly T[], self: PetFootprint, peers: readonly SpacePeer[], roll: number,
): T | undefined {
  const options = props.map((prop) => ({
    prop,
    occupied: peers.filter((peer) => peer.propId === prop.id).length,
    crowd: ambientCrowding({ x: prop.x, y: prop.feetY }, self, peers),
  }));
  const leastOccupied = Math.min(...options.map((option) => option.occupied));
  const free = options.filter((option) => option.occupied === leastOccupied);
  const leastCrowded = Math.min(...free.map((option) => option.crowd));
  // Similar places still retain the original activity weights and seeded randomness.
  const candidates = free.filter((option) => option.crowd <= leastCrowded + 0.12).map((option) => option.prop);
  let remaining = roll * candidates.reduce((sum, prop) => sum + prop.weight, 0);
  return candidates.find((prop) => (remaining -= prop.weight) <= 0) ?? candidates[0];
}
