import { onIdentityReset } from '@/shared/api';
import type { EquipmentState } from './equipment-source';

/**
 * 已載入的設備與點位（伺服器內容，不含瀏覽器暫存的額外欄位）。
 * 載入完成前為空；`EquipmentGate` 載入後，畫面同步讀取這裡，儲存時與它比對出差異。
 */
const empty: EquipmentState = { equipment: [], points: [], revisions: {} };
let current = empty;
onIdentityReset(() => applyEquipmentState(empty));

export function applyEquipmentState(state: EquipmentState) {
  current = state;
}

export const currentEquipmentState = (): EquipmentState => current;

/**
 * 操作員沒有完整的設備清單，只有監控畫面快照提供的設備：
 * 以所載入頁面的設備取代快取中同一子系統、同一批頁面的設備與點位，其他設備不動。
 */
export function applyMonitoredPages(
  subsystemId: string,
  pageIds: readonly string[],
  loaded: Pick<EquipmentState, 'equipment' | 'points'>,
) {
  const replaced = new Set(
    current.equipment
      .filter(
        (item) =>
          item.subsystemId === subsystemId && pageIds.includes(item.pageId),
      )
      .map(({ id }) => id),
  );
  current = {
    ...current,
    equipment: [
      ...current.equipment.filter(({ id }) => !replaced.has(id)),
      ...loaded.equipment,
    ],
    points: [
      ...current.points.filter(({ equipmentId }) => !replaced.has(equipmentId)),
      ...loaded.points,
    ],
  };
}
