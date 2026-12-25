import {
  canSwitch,
  isPinned,
  isNumeric,
  type Equipment,
  type ControlPermission,
  type EquipmentData,
  type Point,
} from '@/features/equipment';

export type Threshold = { readonly lower: number; readonly upper: number };
/** 溫濕度連動：讀值達上限時啟動空調，降到下限時停止。 */
export type HvacLinkage = {
  readonly enabled: boolean;
  /** 控制的開關點位 */
  readonly targetId: string;
  /** 讀值點位 id → 上下限 */
  readonly thresholds: Readonly<Record<string, Threshold>>;
};

/** 任一讀值達上限時啟動，所有讀值降到下限時停止，其餘維持原狀。 */
export function linkedCommand(
  readings: readonly (Threshold & { readonly value: number })[],
  running: boolean,
): boolean {
  if (readings.some(({ value, upper }) => value >= upper)) return true;
  if (readings.length && readings.every(({ value, lower }) => value <= lower))
    return false;
  return running;
}

const isHumidity = ({ unit }: Point) => /^%/.test(unit.trim());
const isTemperature = ({ unit }: Point) => /^(℃|°\s?C)/i.test(unit.trim());

export const defaultThreshold = (point: Point): Threshold =>
  isHumidity(point) ? { lower: 55, upper: 65 } : { lower: 24, upper: 27 };

/** 連動可用的點位：常駐設備的溫度、濕度讀值，以及本頁設備的開關（常駐設備在前）。 */
export function linkagePoints(
  data: EquipmentData,
  equipment: readonly Equipment[],
  mayControl: ControlPermission['point'],
) {
  const pointsOf = ({ id }: Equipment) =>
    data.points.filter(({ equipmentId }) => equipmentId === id);
  const pinned = equipment.filter(isPinned);
  const others = equipment.filter((item) => !isPinned(item));
  return {
    sources: pinned
      .flatMap(pointsOf)
      .filter(
        (point) =>
          !point.writable &&
          isNumeric(point.decode) &&
          (isTemperature(point) || isHumidity(point)),
      ),
    targets: [...pinned, ...others].flatMap((item) =>
      pointsOf(item).filter(
        (point) => canSwitch(point) && mayControl(item, point),
      ),
    ),
  };
}
