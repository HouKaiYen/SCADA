import { api, send } from '@/shared/api';
import type {
  AddressReading,
  AddressReadings,
  ReadFault,
} from '../model/address-readings';

type Client = typeof api;

/** 一個位址的讀值與伺服器讀到它的時間（毫秒；停用而未讀取時為 0）。 */
export type TimedReading = {
  readonly reading: AddressReading;
  readonly at: number;
};

/** 以位址 ID 為鍵的模組讀值。 */
export type ModuleReadings = Readonly<Record<string, TimedReading>>;

/** 指定區段內一個暫存器的讀值；沒有讀取時 at 為 0。 */
export type SegmentReading = {
  readonly offset: number;
  readonly reading: AddressReading;
  readonly at: number;
};

/** 伺服器推送的 ModuleReadingsChanged 內容：只含有變化的位址。 */
export type ModuleReadingsPush = {
  readonly moduleId: string;
  readonly readAt: string;
  readonly changes: readonly {
    readonly addressId: string;
    readonly value?: number;
    readonly fault?: ReadFault;
  }[];
};

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};

const readingOf = (value: unknown, fault: unknown): AddressReading =>
  typeof value === 'number' ? { value } : { fault: fault as ReadFault };

/** Modbus 模組全部位址，或 BACnet 設備全部物件的快照。 */
export async function loadModuleReadings(
  moduleId: string,
  bacnet = false,
  client: Client = api,
): Promise<ModuleReadings> {
  const params = { path: { id: moduleId } };
  const rows: unknown = await send(
    bacnet
      ? client.GET('/api/acquisition/bacnet-devices/{id}/readings', { params })
      : client.GET('/api/acquisition/modules/{id}/readings', { params }),
  );
  return Object.fromEntries(
    (Array.isArray(rows) ? rows : []).map(record).map((item) => [
      String(item.addressId),
      {
        reading: readingOf(item.value, item.fault),
        at: item.readAt ? Date.parse(String(item.readAt)) : 0,
      },
    ]),
  );
}

/** Modbus 模組指定區段（1–4 個位址）的原始值；未建立的位址也各回一筆。 */
export async function loadSegmentReadings(
  moduleId: string,
  area: string,
  offset: number,
  count: number,
  client: Client = api,
): Promise<readonly SegmentReading[]> {
  const rows: unknown = await send(
    client.GET('/api/acquisition/modules/{id}/readings', {
      params: { path: { id: moduleId }, query: { area, offset, count } },
    }),
  );
  return (Array.isArray(rows) ? rows : []).map(record).map((item) => ({
    offset: Number(item.offset),
    reading: readingOf(item.value, item.fault),
    at: item.readAt ? Date.parse(String(item.readAt)) : 0,
  }));
}

export function pushedReadings(push: ModuleReadingsPush): ModuleReadings {
  const at = Date.parse(push.readAt);
  return Object.fromEntries(
    push.changes.map(({ addressId, value, fault }) => [
      addressId,
      { reading: readingOf(value, fault), at },
    ]),
  );
}

/** 快照加上之後的推送；同一位址取讀取時間較新者。 */
export function mergeReadings(
  snapshot: ModuleReadings,
  pushed: ModuleReadings,
): ModuleReadings {
  const merged: Record<string, TimedReading> = { ...snapshot };
  for (const [id, item] of Object.entries(pushed))
    if (!merged[id] || item.at >= merged[id].at) merged[id] = item;
  return merged;
}

export function readingsOf(readings: ModuleReadings): AddressReadings {
  return Object.fromEntries(
    Object.entries(readings).map(([id, item]) => [id, item.reading]),
  );
}

/** 最近一次讀取時間；沒有任何讀取時為 undefined。 */
export function lastReadAt(readings: ModuleReadings): number | undefined {
  const latest = Math.max(0, ...Object.values(readings).map((item) => item.at));
  return latest === 0 ? undefined : latest;
}

/** 診斷訂閱一次最多幾個模組（與伺服器相同）。 */
export const maxLiveModules = 4;

/** 展開中模組的診斷訂閱畫面；超過上限時取最近展開的幾個。 */
export const diagnosticScreen = (moduleIds: readonly string[]) =>
  moduleIds.length === 0
    ? null
    : `diagnostic:${moduleIds.slice(-maxLiveModules).join(',')}`;
