import { queryOptions } from '@tanstack/react-query';
import { applyEquipmentState } from './equipment-snapshot';
import { loadEquipmentHome, loadEquipmentState } from './equipment-source';

/** 設備與點位；每次修改送出後重新讀取，確保修訂號與內容以伺服器為準。 */
/** 設備的所在子系統與頁面；操作員沒有工程資料時用來決定要讀哪一頁。已刪除時為 null。 */
export const equipmentHomeQuery = (id: string) =>
  queryOptions({
    queryKey: ['equipment', 'home', id],
    queryFn: () => loadEquipmentHome(id),
  });

export const equipmentQuery = queryOptions({
  queryKey: ['equipment', 'state'],
  queryFn: async () => {
    const state = await loadEquipmentState();
    applyEquipmentState(state);
    return state;
  },
  refetchOnWindowFocus: false,
});
