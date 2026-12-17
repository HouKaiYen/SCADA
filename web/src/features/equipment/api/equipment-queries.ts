import { queryOptions } from '@tanstack/react-query';
import { applyEquipmentState } from './equipment-snapshot';
import { loadEquipmentState } from './equipment-source';

/** 設備與點位；每次修改送出後重新讀取，確保修訂號與內容以伺服器為準。 */
export const equipmentQuery = queryOptions({
  queryKey: ['equipment', 'state'],
  queryFn: async () => {
    const state = await loadEquipmentState();
    applyEquipmentState(state);
    return state;
  },
  refetchOnWindowFocus: false,
});
