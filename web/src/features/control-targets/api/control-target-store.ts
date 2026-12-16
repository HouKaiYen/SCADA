import { alarmRows } from '@/features/alarms';
import { loadGroups } from '@/features/alarms';
import { loadEquipmentData, placeOf, siteInfo } from '@/features/equipment';
import {
  buildCatalog,
  type ControlTargetCatalog,
} from '../model/control-target';

/** 依目前的設備、點位與警報群組建立控制目標目錄。 */
export function loadCatalog(): ControlTargetCatalog {
  const data = loadEquipmentData();
  const site = siteInfo();
  const groups = loadGroups(alarmRows(data, placeOf(data, site)), site.pages);
  return buildCatalog(data, groups, site);
}
