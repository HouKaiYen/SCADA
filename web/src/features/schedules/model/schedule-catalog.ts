import {
  buildCatalog,
  type ControlTarget,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import { isPulse, siteInfo, type EquipmentData } from '@/features/equipment';
import {
  currentButtons,
  currentGroups,
  virtualTargets,
  type VirtualTarget,
} from '@/features/virtual-buttons';
import type { ScheduleTargetView } from '../api/schedule-api';

/** 按鈕式點位的唯一動作 */
const pulseStates = [{ value: 1, text: '送出' }];

/**
 * 排程可引用的控制對象：伺服器上的設備點位、虛擬按鍵與控制群組。
 * 操作員只有部分設備資料，缺少的點位以排程清單回傳的名稱、位置與是否有效補上。
 */
export function scheduleCatalog(
  data: EquipmentData,
  views: readonly ScheduleTargetView[] = [],
  site = siteInfo(),
  virtual: readonly VirtualTarget[] = virtualTargets(
    currentButtons(),
    currentGroups(),
  ),
): ControlTargetCatalog {
  const byId = new Map<string, ControlTarget>(
    [...virtual, ...buildCatalog(data, [], site).points].map((point) => [
      point.id,
      point,
    ]),
  );
  for (const point of data.points)
    if (isPulse(point))
      byId.set(point.id, {
        ...byId.get(point.id)!,
        pulse: true,
        states: pulseStates,
      });
  const known = new Set(byId.keys());
  for (const view of views) {
    if (known.has(view.pointId)) continue;
    const before = byId.get(view.pointId);
    byId.set(view.pointId, {
      id: view.pointId,
      label: view.name,
      unit: '',
      subsystemId: view.subsystemId,
      pageId: view.pageId,
      writable: (before?.writable ?? false) || (!view.arming && view.valid),
      arming: (before?.arming ?? false) || (view.arming && view.valid),
    });
  }
  return {
    points: [...byId.values()],
    alarms: [],
    point: (id) => byId.get(id),
  };
}
