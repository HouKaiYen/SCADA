import { isFirePanel } from './fire-panel';
import type { Equipment } from './equipment';

/** 頁面本來就列出所有設備（開關清單、卡片或警報群組），不需要選擇 */
const alwaysShown = new Set(['lighting', 'energy', 'elevator']);
export const canPin = (
  equipment: Pick<Equipment, 'subsystemId' | 'firePanel'>,
) => !alwaysShown.has(equipment.subsystemId) && !isFirePanel(equipment);

/** 設備卡片是否固定顯示在平面圖旁，未設定時不顯示。 */
export const isPinned = (equipment: Equipment) =>
  canPin(equipment) && equipment.pinned === true;
