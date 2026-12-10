import type { Equipment } from './io';

/** 頁面本來就列出所有設備（開關清單或卡片），不需要選擇 */
const alwaysShown = new Set(['lighting', 'energy', 'elevator']);
export const canPin = (subsystemId: string) => !alwaysShown.has(subsystemId);

/** 設備卡片是否固定顯示在平面圖旁，未設定時不顯示。 */
export const isPinned = ({ pinned, subsystemId }: Equipment) =>
  canPin(subsystemId) && pinned === true;
