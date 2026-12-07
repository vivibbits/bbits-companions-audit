/** Desk furniture turns in Y-X-Z order, shared by viewport fitting and Three.js. */
export type PlacementPoint = readonly [number, number, number];

export function modelBox(min: PlacementPoint, max: PlacementPoint): PlacementPoint[] {
  const points: PlacementPoint[] = [];
  for (const x of [min[0],max[0]]) for (const y of [min[1],max[1]]) for (const z of [min[2],max[2]]) points.push([x,y,z]);
  return points;
}

export function placementOrientation(bounds: readonly PlacementPoint[], yaw = 0, pitch = 0, roll = 0) {
  const radians = (n: number) => n * Math.PI / 180;
  const sy=Math.sin(radians(yaw)), cy=Math.cos(radians(yaw));
  const sp=Math.sin(radians(pitch)), cp=Math.cos(radians(pitch));
  const sr=Math.sin(radians(roll)), cr=Math.cos(radians(roll));
  const raw = (x: number,y: number,z: number): PlacementPoint => {
    const a=x*cr-y*sr, b=x*sr+y*cr;
    const yy=b*cp-z*sp, zz=b*sp+z*cp;
    return [a*cy+zz*sy, yy, zz*cy-a*sy];
  };
  const tilted = !!(pitch || roll);
  const groundLift = tilted && bounds.length ? -Math.min(...bounds.map(p=>raw(...p)[1])) : 0;
  const point = (x: number,y: number,z: number): PlacementPoint => {
    const p=raw(x,y,z);return [p[0],p[1]+groundLift,p[2]];
  };
  return { groundLift, point, tilted };
}

export function placementAngleKey(yaw = 0, pitch = 0, roll = 0): string {
  return pitch || roll ? yaw + ':' + pitch + ':' + roll : String(yaw);
}
