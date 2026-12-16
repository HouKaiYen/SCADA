import type { CommunicationData } from '../model/communication-data';

/** 預覽版的通訊模組與位址；設備與點位另存（equipment 的 equipment-store）。 */
const key = 'scada-preview-communication-v1';

/** 讀取已儲存的通訊資料；尚未儲存或資料損壞時為 undefined，由呼叫端決定預設。 */
export function loadCommunicationData(): CommunicationData | undefined {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (typeof value !== 'object' || value === null) return undefined;
    const { modules, addresses } = value as Record<string, unknown>;
    return Array.isArray(modules) && Array.isArray(addresses)
      ? ({ modules, addresses } as CommunicationData)
      : undefined;
  } catch {
    return undefined;
  }
}

export function saveCommunicationData({
  modules,
  addresses,
}: CommunicationData) {
  localStorage.setItem(key, JSON.stringify({ modules, addresses }));
}
