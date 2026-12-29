import { queryOptions } from '@tanstack/react-query';
import { loadBacnetState } from './bacnet-source';
import { loadSegmentReadings } from './module-readings-source';
import { loadModbusState } from './communication-source';
import {
  applyCommunicationState,
  type CommunicationState,
} from './communication-store';

/** 位址原始值快照的查詢鍵前綴。 */
export const readingsKey = ['communication', 'readings'] as const;

/** 通訊設定；儲存後由畫面重新讀取，確保連線與模組狀態以伺服器為準。 */
export const communicationQuery = queryOptions({
  queryKey: ['communication', 'settings'],
  queryFn: async (): Promise<CommunicationState> => {
    const [modbus, bacnet] = await Promise.all([
      loadModbusState(),
      loadBacnetState(),
    ]);
    const state = {
      connections: modbus.connections,
      modules: [...modbus.modules, ...bacnet.modules],
      addresses: [...modbus.addresses, ...bacnet.addresses],
    };
    applyCommunicationState(state);
    return state;
  },
  refetchOnWindowFocus: false,
});

/** 點位設定用的區段原始值：開啟時讀一次，之後由使用者重新讀取。 */
export const segmentReadingsQuery = (
  moduleId: string,
  area: string,
  offset: number,
  count: number,
) =>
  queryOptions({
    queryKey: [...readingsKey, moduleId, area, offset, count],
    queryFn: () => loadSegmentReadings(moduleId, area, offset, count),
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
