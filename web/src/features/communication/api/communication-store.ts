import { onIdentityReset } from '@/shared/api';
import type { Address, AddressSource } from '../model/address';
import type { ModbusConnection } from '../model/communication';
import type { CommunicationData } from '../model/communication-data';

/** 伺服器的通訊設定：Modbus 連線，與兩種協定的模組（BACnet 為設備）及位址（BACnet 為物件）。 */
export type CommunicationState = {
  readonly connections: readonly ModbusConnection[];
  readonly modules: readonly AddressSource[];
  readonly addresses: readonly Address[];
};

/**
 * 已載入的通訊設定。
 * 載入完成前為空；`CommunicationGate` 載入後，畫面與設備資料同步讀取這裡。
 */
const empty: CommunicationState = {
  connections: [],
  modules: [],
  addresses: [],
};
let current = empty;
onIdentityReset(() => applyCommunicationState(empty));

export function applyCommunicationState(state: CommunicationState) {
  current = state;
}

export const loadConnections = (): ModbusConnection[] => [
  ...current.connections,
];

export const loadCommunicationData = (): CommunicationData => ({
  modules: [...current.modules],
  addresses: [...current.addresses],
});
