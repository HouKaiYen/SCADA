import { queryOptions } from '@tanstack/react-query';
import { loadBacnetDevices, loadBacnetState } from './bacnet-source';
import { statusRefreshMs } from './communication-status-queries';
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

/** 通訊狀態頁的 BACnet 設備；與 Modbus 的狀態以相同間隔重新讀取。 */
export const bacnetDevicesQuery = queryOptions({
  queryKey: ['communication', 'bacnet-devices'],
  queryFn: () => loadBacnetDevices(),
  refetchInterval: statusRefreshMs,
});
