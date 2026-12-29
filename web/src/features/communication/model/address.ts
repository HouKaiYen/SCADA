import type { LinkStatus } from './communication';
import {
  isBacnetArea,
  objectTypeOf,
  objectTypes,
  type BacnetArea,
} from './bacnet-objects';

export type ModbusArea =
  'coil' | 'discreteInput' | 'inputRegister' | 'holdingRegister';
/** Modbus 區段或 BACnet 物件類型 */
export type Area = ModbusArea | BacnetArea;

/** Modbus 通訊模組：連線底下的一個站號，例如 IO 模組、PLC、電表。 */
export type CommunicationModule = {
  readonly id: string;
  readonly connectionId: string;
  readonly name: string;
  readonly unitId: number;
  /** 一次最多讀取幾個暫存器、幾個線圈或接點；未設定時採預設值 */
  readonly registerBlock?: number;
  readonly coilBlock?: number;
  /** 建立時選用的設備設定檔型號，只供顯示 */
  readonly templateName?: string;
  /** 模組通訊是否正常；由伺服器的通訊狀態推得，尚無資料時視為正常 */
  readonly online: boolean;
  /** 伺服器彙總的通訊狀態（已啟用位址最近一筆樣本的品質） */
  readonly status?: LinkStatus;
};

/** BACnet/IP 設備：以 IP 與連接埠直接通訊，不需先建立連線。 */
export type BacnetDevice = {
  readonly id: string;
  readonly protocol: 'bacnetIp';
  readonly name: string;
  readonly host: string;
  readonly port: number;
  /** 每輪讀完後的休息時間（毫秒）；未設定為 100 */
  readonly roundPauseMs?: number;
  /** 設備通訊是否正常；由伺服器的通訊狀態推得，尚無資料時視為正常 */
  readonly online: boolean;
  /** 伺服器彙總的通訊狀態（使用中物件最近一筆樣本的品質） */
  readonly status?: LinkStatus;
};

/** 通訊位址的來源 */
export type AddressSource = CommunicationModule | BacnetDevice;

export const isBacnet = (module: AddressSource): module is BacnetDevice =>
  'protocol' in module;

export const modulesOf = (
  modules: readonly AddressSource[],
  connectionId: string,
): CommunicationModule[] =>
  modules.filter(
    (item): item is CommunicationModule =>
      !isBacnet(item) && item.connectionId === connectionId,
  );

/** 模組上的一個原始通訊位址：一個位元、一個 16 位元暫存器或一個 BACnet 物件。 */
export type Address = {
  readonly id: string;
  readonly moduleId: string;
  readonly area: Area;
  /** 協定位址（自 0 起）；BACnet 為物件編號 */
  readonly offset: number;
  readonly note: string;
};

const prefixes: Record<ModbusArea, string> = {
  coil: '0',
  discreteInput: '1',
  inputRegister: '3',
  holdingRegister: '4',
};
const areaByPrefix: Record<string, ModbusArea> = {
  '0': 'coil',
  '1': 'discreteInput',
  '3': 'inputRegister',
  '4': 'holdingRegister',
};
const areaOrder: readonly Area[] = [
  'coil',
  'discreteInput',
  'inputRegister',
  'holdingRegister',
  ...objectTypes.map((item) => item.area),
];

export const areaNames: Record<ModbusArea, string> = {
  coil: 'Coil（0x）',
  discreteInput: 'Discrete Input（1x）',
  inputRegister: 'Input Register（3x）',
  holdingRegister: 'Holding Register（4x）',
};

/** Coil（0x）、Holding Register（4x）與 BACnet 輸出、值物件可寫入，其餘只能讀取。 */
export const canWrite = (area: Area) =>
  area === 'coil' ||
  area === 'holdingRegister' ||
  objectTypeOf(area)?.writable === true;

export const maxBatch = 500;

export const isBitArea = (area: Area) =>
  area === 'coil' || area === 'discreteInput' || area.startsWith('binary');

/** Modbus 16 位元暫存器：需選擇解碼方式，可拆成多個點位。 */
export const isRegister = (area: Area) =>
  area === 'inputRegister' || area === 'holdingRegister';

/** 以 Modbus 參考位址表示：00001、10001、30001、40001，超過 9999 用 6 碼；BACnet 物件為 AI-3。 */
export function formatRef(area: Area, offset: number) {
  if (isBacnetArea(area)) return `${objectTypeOf(area)?.code}-${offset}`;
  const number = offset + 1;
  return `${prefixes[area]}${String(number).padStart(number > 9999 ? 5 : 4, '0')}`;
}

export const addressRef = (item: Pick<Address, 'area' | 'offset'>) =>
  formatRef(item.area, item.offset);

/** 解析 5 或 6 碼參考位址，首碼 0／1／3／4 決定區段。 */
export function parseRef(
  text: string,
): { area: ModbusArea; offset: number } | undefined {
  const value = text.trim();
  if (!/^[0134](\d{4}|\d{5})$/.test(value)) return undefined;
  const number = Number(value.slice(1));
  if (number < 1 || number > 65536) return undefined;
  return { area: areaByPrefix[value[0]], offset: number - 1 };
}

type NewAddress = Omit<Address, 'id'>;

/** 手動加範圍：起訖須同一區段。 */
export function generateRange(
  moduleId: string,
  from: string,
  to: string,
  note: string,
): { ok: true; addresses: NewAddress[] } | { ok: false; error: string } {
  const start = parseRef(from);
  const end = parseRef(to === '' ? from : to);
  if (!start || !end)
    return { ok: false, error: '位址須為 00001、10001、30001、40001 這類格式' };
  if (start.area !== end.area)
    return { ok: false, error: '起訖位址須在同一區段（首碼相同）' };
  if (end.offset < start.offset)
    return { ok: false, error: '結束位址不可小於起始位址' };
  const count = end.offset - start.offset + 1;
  if (count > maxBatch)
    return { ok: false, error: `單次最多 ${maxBatch} 個位址` };
  return {
    ok: true,
    addresses: Array.from({ length: count }, (_, index) => ({
      moduleId,
      area: start.area,
      offset: start.offset + index,
      note: count === 1 ? note.trim() : '',
    })),
  };
}

/** 以協定位址（自 0 起，Modbus 封包中的位址）與區段加範圍，換算為參考位址後產生。 */
export function generateProtocolRange(
  moduleId: string,
  area: ModbusArea,
  from: string,
  to: string,
  note: string,
): ReturnType<typeof generateRange> {
  const parse = (text: string) => {
    const value = text.trim();
    if (!/^\d+$/.test(value)) return undefined;
    const number = Number(value);
    return number <= 65535 ? number : undefined;
  };
  const start = parse(from);
  const end = to.trim() === '' ? start : parse(to);
  if (start === undefined || end === undefined)
    return { ok: false, error: '協定位址須為 0–65535 的整數' };
  return generateRange(
    moduleId,
    formatRef(area, start),
    formatRef(area, end),
    note,
  );
}

/** 解析 CSV 或自 Excel 貼上的表格：位址, 備註(選填)。第一列為標題時略過。 */
export function parseImport(moduleId: string, text: string) {
  const addresses: NewAddress[] = [];
  const errors: { line: number; message: string }[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    if (raw.trim() === '') return;
    const [cell = '', note = ''] = raw.split(/\t|,/).map((item) => item.trim());
    const ref = parseRef(cell);
    if (!ref) {
      if (index !== 0)
        errors.push({ line: index + 1, message: `位址「${cell}」不正確` });
      return;
    }
    addresses.push({ moduleId, ...ref, note });
  });
  return { addresses, errors };
}

/** 合併新位址，略過同模組同區段同位址的重複項目。 */
export function mergeAddresses(
  existing: readonly Address[],
  added: readonly NewAddress[],
  createId: () => string,
) {
  const keys = new Set(
    existing.map((item) => `${item.moduleId}|${item.area}|${item.offset}`),
  );
  const addresses = [...existing];
  let count = 0;
  for (const item of added) {
    const key = `${item.moduleId}|${item.area}|${item.offset}`;
    if (keys.has(key)) continue;
    keys.add(key);
    addresses.push({ ...item, id: createId() });
    count++;
  }
  return { addresses, added: count, skipped: added.length - count };
}

export function sortAddresses(list: readonly Address[]) {
  return [...list].sort(
    (a, b) =>
      areaOrder.indexOf(a.area) - areaOrder.indexOf(b.area) ||
      a.offset - b.offset,
  );
}
