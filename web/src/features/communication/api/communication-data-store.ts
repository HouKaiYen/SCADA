import type { CommunicationData } from '../model/communication-data';
import { bacnetPart } from './communication-source';
import { currentModbusState } from './communication-store';

/** Modbus 的模組與位址在伺服器；BACnet 設備與物件仍存在瀏覽器（等 BACnet 改接後端）。 */
const key = 'scada-preview-bacnet-v1';

function loadBacnet(): CommunicationData {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (typeof value !== 'object' || value === null)
      return { modules: [], addresses: [] };
    const { modules, addresses } = value as Record<string, unknown>;
    return Array.isArray(modules) && Array.isArray(addresses)
      ? ({ modules, addresses } as CommunicationData)
      : { modules: [], addresses: [] };
  } catch {
    return { modules: [], addresses: [] };
  }
}

/** 伺服器的 Modbus 資料加上瀏覽器的 BACnet 資料。 */
export function loadCommunicationData(): CommunicationData {
  const { modules, addresses } = currentModbusState();
  const bacnet = loadBacnet();
  return {
    modules: [...modules, ...bacnet.modules],
    addresses: [...addresses, ...bacnet.addresses],
  };
}

/** 只保存 BACnet 的部分；Modbus 的修改由 `syncModbus` 送到伺服器。 */
export function saveBacnetData(data: CommunicationData) {
  const { modules, addresses } = bacnetPart(data);
  localStorage.setItem(key, JSON.stringify({ modules, addresses }));
}
