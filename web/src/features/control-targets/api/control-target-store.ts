import { currentAlarmGroups } from '@/features/alarms';
import { loadEquipmentData, siteInfo } from '@/features/equipment';
import {
  currentButtons,
  currentGroups,
  virtualTargets,
} from '@/features/virtual-buttons';
import {
  buildCatalog,
  type ControlTargetCatalog,
} from '../model/control-target';

/**
 * 依目前的設備、點位、警報群組，以及已讀取的虛擬按鍵與控制群組建立控制目標目錄。
 */
export function loadCatalog(): ControlTargetCatalog {
  const data = loadEquipmentData();
  const site = siteInfo();
  const base = buildCatalog(data, currentAlarmGroups(), site);
  const extra = virtualTargets(currentButtons(), currentGroups());
  const points = [...extra, ...base.points];
  const byId = new Map(points.map((point) => [point.id, point]));
  return { ...base, points, point: (id) => byId.get(id) };
}
