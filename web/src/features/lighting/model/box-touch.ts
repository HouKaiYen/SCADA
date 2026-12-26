import {
  pointLightRadius,
  ringsOf,
  type Light,
  type Position,
  type Ring,
} from './lighting';

export type Box = {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
};

export const isInside = ({ x, y }: Position, box: Box) =>
  x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

/** 線段有任何一部分在框內。 */
export function segmentTouches(from: Position, to: Position, box: Box) {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  let [enter, leave] = [0, 1];
  for (const [step, room] of [
    [-dx, from.x - box.left],
    [dx, box.right - from.x],
    [-dy, from.y - box.top],
    [dy, box.bottom - from.y],
  ]) {
    if (step === 0 && room < 0) return false;
    if (step < 0) enter = Math.max(enter, room / step);
    if (step > 0) leave = Math.min(leave, room / step);
  }
  return enter <= leave;
}

const outlineTouches = (ring: Ring, box: Box) =>
  ring.some((point, index) =>
    segmentTouches(point, ring[(index + 1) % ring.length], box),
  );

function contains(ring: Ring, { x, y }: Position) {
  let inside = false;
  ring.forEach((from, index) => {
    const to = ring[(index + 1) % ring.length];
    if (
      from.y > y !== to.y > y &&
      x < from.x + ((y - from.y) / (to.y - from.y)) * (to.x - from.x)
    )
      inside = !inside;
  });
  return inside;
}

/** 框碰到輪廓或整個框在輪廓裡。 */
export const ringTouches = (ring: Ring, box: Box) =>
  outlineTouches(ring, box) || contains(ring, { x: box.left, y: box.top });

/** 框碰到燈具的任何部分；整個框都在挖空範圍內時不算。 */
export function lightTouches(light: Light, box: Box) {
  if (light.kind === 'point') {
    const x = Math.min(box.right, Math.max(box.left, light.x));
    const y = Math.min(box.bottom, Math.max(box.top, light.y));
    return Math.hypot(x - light.x, y - light.y) <= pointLightRadius;
  }
  const corner = { x: box.left, y: box.top };
  return (
    ringsOf(light).some((ring) => outlineTouches(ring, box)) ||
    (contains(light.points, corner) &&
      !light.holes?.some((hole) => contains(hole, corner)))
  );
}
