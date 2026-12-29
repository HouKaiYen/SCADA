import type { Picks } from './light-selection';
import {
  bounds,
  clamp,
  mapRings,
  pointLightRadius,
  type Axis,
  type Light,
  type PlanSize,
  type Position,
  type Ring,
  type VertexKey,
} from './lighting';

export type Operation = 'move' | 'rotate' | 'scale';

type Gesture = {
  readonly operation: Operation;
  readonly axis?: Axis;
  /** 鍵盤輸入的數值，優先於指標 */
  readonly typed: string;
  /** 圖面座標：選取範圍中心、指標起點與目前位置 */
  readonly center: Position;
  readonly from: Position;
  readonly at: Position;
};

/** 對選取的燈具或角點套用座標轉換。 */
const mapPicks = (
  lights: readonly Light[],
  picks: Picks,
  change: (point: Position) => Position,
): readonly Light[] =>
  lights.map((light) => {
    const pick = picks.find(({ id }) => id === light.id);
    if (!pick) return light;
    if (light.kind === 'point') return { ...light, ...change(light) };
    const isPicked = (key: VertexKey) => pick.keys?.includes(key) ?? true;
    return mapRings(light, (points, ring) =>
      points.map(({ x, y }, index) =>
        isPicked(`${ring}:${index}`) ? change({ x, y }) : { x, y },
      ),
    );
  });

/** 選取範圍佔用的座標。 */
function occupied(lights: readonly Light[], picks: Picks): Ring {
  const points: Position[] = [];
  for (const light of lights) {
    if (!picks.some(({ id }) => id === light.id)) continue;
    if (light.kind === 'point')
      for (const offset of [-pointLightRadius, pointLightRadius])
        points.push({ x: light.x + offset, y: light.y + offset });
    else
      mapPicks([light], picks, (point) => {
        points.push(point);
        return point;
      });
  }
  return points;
}

/** 選取範圍的中心。 */
export function picksCenter(lights: readonly Light[], picks: Picks): Position {
  const { x, y } = bounds(occupied(lights, picks));
  return { x, y };
}

/** 一起移動：保持相對位置，任何一個都不超出圖面。 */
export function movePicks(
  lights: readonly Light[],
  picks: Picks,
  dx: number,
  dy: number,
  size: PlanSize,
): readonly Light[] {
  const points = occupied(lights, picks);
  if (!points.length) return lights;
  const { left, right, top, bottom } = bounds(points);
  const stepX = clamp(dx, -left, size.width - right);
  const stepY = clamp(dy, -top, size.height - bottom);
  return mapPicks(lights, picks, ({ x, y }) => ({
    x: x + stepX,
    y: y + stepY,
  }));
}

/** 套用轉換後推回圖面內；放不下時沒有結果。 */
function changeInside(
  lights: readonly Light[],
  picks: Picks,
  size: PlanSize,
  change: (point: Position) => Position,
) {
  const next = mapPicks(lights, picks, (point) => {
    const { x, y } = change(point);
    return { x: Math.round(x), y: Math.round(y) };
  });
  const { left, right, top, bottom } = bounds(occupied(next, picks));
  return right - left > size.width || bottom - top > size.height
    ? undefined
    : movePicks(next, picks, 0, 0, size);
}

const degrees = ({ x, y }: Position, center: Position) =>
  (Math.atan2(center.y - y, x - center.x) * 180) / Math.PI;
const distance = ({ x, y }: Position, center: Position) =>
  Math.max(1, Math.hypot(x - center.x, y - center.y));

/** 手勢的數值：移動為向右與向上的距離，旋轉為逆時針角度，縮放為水平與垂直的倍率。 */
export function amountOf(gesture: Gesture): readonly [number, number] {
  const { operation, axis, typed, center, from, at } = gesture;
  const entered = Number.parseFloat(typed);
  const value = Number.isNaN(entered) ? undefined : entered;
  if (operation === 'rotate') {
    const turned = degrees(at, center) - degrees(from, center);
    return [value ?? ((turned + 540) % 360) - 180, 0];
  }
  if (operation === 'scale') {
    const factor = value ?? distance(at, center) / distance(from, center);
    return [axis === 'y' ? 1 : factor, axis === 'x' ? 1 : factor];
  }
  // 沒有鎖定軸向時，輸入的數值為水平距離
  if (value !== undefined) return axis === 'y' ? [0, value] : [value, 0];
  return [axis === 'y' ? 0 : at.x - from.x, axis === 'x' ? 0 : from.y - at.y];
}

/** 套用手勢；結果放不進圖面時回傳空值。 */
export function applyGesture(
  lights: readonly Light[],
  picks: Picks,
  gesture: Gesture,
  size: PlanSize,
): readonly Light[] | undefined {
  const [first, second] = amountOf(gesture);
  const { center, operation } = gesture;
  if (operation === 'move')
    return movePicks(lights, picks, first, -second, size);
  if (operation === 'scale')
    return changeInside(lights, picks, size, ({ x, y }) => ({
      x: center.x + (x - center.x) * first,
      y: center.y + (y - center.y) * second,
    }));
  const angle = (first * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return changeInside(lights, picks, size, ({ x, y }) => ({
    x: center.x + (x - center.x) * cos + (y - center.y) * sin,
    y: center.y - (x - center.x) * sin + (y - center.y) * cos,
  }));
}
