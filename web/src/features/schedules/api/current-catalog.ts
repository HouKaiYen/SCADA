import { currentEquipmentState, loadEquipmentData } from '@/features/equipment';
import { currentSiteConfig } from '@/features/site';
import { currentButtons, currentGroups } from '@/features/virtual-buttons';
import { scheduleCatalog } from '../model/schedule-catalog';

let sources: readonly unknown[] = [];
let catalog: ReturnType<typeof scheduleCatalog> | undefined;

/**
 * 依目前載入的設備、虛擬按鍵與控制群組建立的控制目錄，全頁共用一份；
 * 內容沒有換過時沿用，不因重新繪製而重算整個案場。
 */
export function currentScheduleCatalog() {
  const latest = [
    currentEquipmentState(),
    currentButtons(),
    currentGroups(),
    currentSiteConfig(),
  ];
  if (!catalog || latest.some((source, index) => source !== sources[index])) {
    sources = latest;
    catalog = scheduleCatalog(loadEquipmentData());
  }
  return catalog;
}
