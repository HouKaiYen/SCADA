import {
  armingStates,
  disabledPoints,
  liveReadings,
  pointOnline,
} from './equipment-store';
import type { EquipmentData, Point } from '../model/equipment';
import { indexById } from '../model/equipment-index';
import { noReadingReason, noReadingText } from '../model/no-reading';
import {
  isArmed,
  isOnValue,
  simValue,
  type Simulation,
} from '../model/simulation';

/** 監控卡片讀取點位現況的方式：有模擬值時以模擬值為準。 */
export function deviceReadings(data: EquipmentData, sim: Simulation) {
  const valueOf = (point: Point) => simValue(point, sim, liveReadings);
  /** 點位所屬通訊已停用（模擬值優先）。 */
  const isDisabled = (point: Point) =>
    sim[point.id]?.value === undefined && disabledPoints[point.id] === true;
  /** 沒有真實讀值的原因；有模擬值（點位總表）時視為有讀值。 */
  const missingReason = (point: Point) =>
    sim[point.id]?.value !== undefined
      ? undefined
      : noReadingReason(point, {
          hasAddress: indexById(data.addresses).has(point.addressId),
          online: pointOnline(point, data),
          disabled: isDisabled(point),
          live: liveReadings,
        });
  const isOffline = (point: Point) =>
    sim[point.id]?.offline === true || missingReason(point) !== undefined;
  /** 離線點位的顯示文字：沒有讀值時附原因。 */
  const offlineText = (point: Point) => {
    if (isDisabled(point)) return '已停用';
    const reason = missingReason(point);
    return reason ? noReadingText(reason) : '—';
  };
  return {
    valueOf,
    isDisabled,
    isOffline,
    offlineText,
    isOn: (point: Point) => isOnValue(point, valueOf(point)),
    armedOf: (point: Point) => isArmed(point, sim, armingStates),
  };
}

export type DeviceReadings = ReturnType<typeof deviceReadings>;
