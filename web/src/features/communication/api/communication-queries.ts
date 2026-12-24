import { queryOptions } from '@tanstack/react-query';
import { loadModbusState } from './communication-source';
import { applyModbusState } from './communication-store';

/** 位址原始值快照的查詢鍵前綴。 */
export const readingsKey = ['communication', 'readings'] as const;

/** 通訊設定；儲存後由畫面重新讀取，確保連線與模組狀態以伺服器為準。 */
export const communicationQuery = queryOptions({
  queryKey: ['communication', 'modbus'],
  queryFn: async () => {
    const state = await loadModbusState();
    applyModbusState(state);
    return state;
  },
  refetchOnWindowFocus: false,
});
