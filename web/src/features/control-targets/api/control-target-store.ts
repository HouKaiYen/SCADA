import { alarmRows } from '@/features/alarms';
import { loadGroups } from '@/features/alarms';
import { loadEquipmentData, placeOf, siteInfo } from '@/features/equipment';
import {
  loadButtons,
  loadControlGroups,
  virtualTargets,
} from '@/features/virtual-buttons';
import {
  buildCatalog,
  type ControlTargetCatalog,
} from '../model/control-target';

/**
 * 依目前的設備、點位與警報群組建立控制目標目錄。
 * 【畫面範例】另外加入虛擬按鍵與控制群組，讓連動與排程可以選用。
 */
export function loadCatalog(): ControlTargetCatalog {
  const data = loadEquipmentData();
  const site = siteInfo();
  const groups = loadGroups(alarmRows(data, placeOf(data, site)), site.pages);
  const base = buildCatalog(data, groups, site);
  const extra = virtualTargets(loadButtons(), loadControlGroups());
  const points = [...extra, ...base.points];
  const byId = new Map(points.map((point) => [point.id, point]));
  return { ...base, points, point: (id) => byId.get(id) };
}
