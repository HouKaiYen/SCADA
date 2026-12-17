import type { EquipmentState } from './equipment-source';

/**
 * 已載入的設備與點位（伺服器內容，不含瀏覽器暫存的額外欄位）。
 * 載入完成前為空；`EquipmentGate` 載入後，畫面同步讀取這裡，儲存時與它比對出差異。
 */
let current: EquipmentState = { equipment: [], points: [], revisions: {} };

export function applyEquipmentState(state: EquipmentState) {
  current = state;
}

export const currentEquipmentState = (): EquipmentState => current;
