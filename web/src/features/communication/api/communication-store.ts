import type { ModbusConnection } from '../model/communication';
import type { ModbusState } from './communication-source';

/**
 * 已載入的 Modbus 通訊設定（連線、模組、位址），來自伺服器。
 * 載入完成前為空；`CommunicationGate` 載入後，畫面與設備資料同步讀取這裡。
 */
let current: ModbusState = { connections: [], modules: [], addresses: [] };

export function applyModbusState(state: ModbusState) {
  current = state;
}

export const currentModbusState = (): ModbusState => current;

export const loadConnections = (): ModbusConnection[] => [
  ...current.connections,
];
