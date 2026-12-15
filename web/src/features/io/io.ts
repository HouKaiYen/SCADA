import type { AlarmTarget } from './alarm-target';
import type { CardRows } from '@/shared/floor-plan/card-layout';
import type { IconKind, IconState } from '@/shared/floor-plan/types';
import {
  isBacnetArea,
  objectTypeOf,
  objectTypes,
  type BacnetArea,
} from './bacnet-objects';
import type { CodeRadix } from './code-radix';
import {
  aggregateStatus,
  type LinkStatus,
} from '@/features/communication/communication';

export type ModbusArea =
  'coil' | 'discreteInput' | 'inputRegister' | 'holdingRegister';
/** Modbus 區段或 BACnet 物件類型 */
export type Area = ModbusArea | BacnetArea;
export type RegisterFormat =
  | 'uint16'
  | 'int16'
  | 'uint32'
  | 'int32'
  | 'float32'
  | 'uint64'
  | 'int64'
  | 'float64'
  /** BCD：每 4 位元為一位十進位數字（水表等），16 位元與 32 位元 */
  | 'bcd16'
  | 'bcd32';
export type AlarmLevel = '重大' | '一般' | '提示';
export type AlarmCondition = 'on' | 'off' | 'high' | 'low' | 'code';
/** 多狀態點位的一種狀態：代碼、顯示文字與警報等級（未設定等級時不產生警報）。 */
export type CodeState = {
  readonly code: string;
  readonly text: string;
  readonly level?: AlarmLevel;
  /** 此代碼在卡片與標記上顯示的圖示；未選時沿用點位圖示 */
  readonly icon?: IconKind;
  /** 所選圖示的外觀（雙狀態圖示的停止或運轉外觀）；未選時依開關判斷 */
  readonly iconState?: IconState;
  /** 只有兩個代碼時，此代碼代表開（運轉）；都沒選時為第二個代碼 */
  readonly on?: boolean;
};

/** 兩個代碼的代碼對照：哪個代碼是開、哪個是關；不是兩個代碼時為 undefined。 */
export function onOffCodes<T extends CodeState>(
  codes: readonly T[],
): { readonly on: T; readonly off: T } | undefined {
  if (codes.length !== 2) return undefined;
  const on = codes.find((item) => item.on) ?? codes[1];
  return { on, off: codes[0] === on ? codes[1] : codes[0] };
}
/** 雙位元組合代碼：「位元 1 位元 2」 */
export type PairCode = '10' | '01' | '00' | '11';
/** 雙位元組合的一種狀態。 */
export type PairState = CodeState & { readonly code: PairCode };

/** Modbus 通訊模組：連線底下的一個站號，例如 IO 模組、PLC、電表。 */
export type ModbusModule = {
  readonly id: string;
  readonly connectionId: string;
  readonly name: string;
  readonly unitId: number;
  /** 預覽用：模擬模組通訊是否正常 */
  readonly online: boolean;
};

/** BACnet/IP 設備：以 IP 與連接埠直接通訊，不需先建立連線。 */
export type BacnetDevice = {
  readonly id: string;
  readonly protocol: 'bacnetIp';
  readonly name: string;
  readonly host: string;
  readonly port: number;
  /** 預覽用：模擬設備通訊是否正常 */
  readonly online: boolean;
};

/** 通訊位址的來源 */
export type IoModule = ModbusModule | BacnetDevice;

export const isBacnet = (module: IoModule): module is BacnetDevice =>
  'protocol' in module;

export const modulesOf = (
  modules: readonly IoModule[],
  connectionId: string,
): ModbusModule[] =>
  modules.filter(
    (item): item is ModbusModule =>
      !isBacnet(item) && item.connectionId === connectionId,
  );

/** 模組上的一個原始通訊位址：一個位元、一個 16 位元暫存器或一個 BACnet 物件。 */
export type IoAddress = {
  readonly id: string;
  readonly moduleId: string;
  readonly area: Area;
  /** 協定位址（自 0 起）；BACnet 為物件編號 */
  readonly offset: number;
  readonly note: string;
};

export type MeterKind = 'electric' | 'water';
/** 電表與水表的量測項目 */
export type MeterItemKey =
  | 'voltage'
  | 'current'
  | 'power'
  | 'frequency'
  | 'reactivePower'
  | 'powerFactor'
  | 'energy'
  | 'flow'
  | 'volume';

/** 某子系統的某一頁（平面圖頁或點位總表） */
export type PagePlacement = {
  readonly subsystemId: string;
  readonly pageId: string;
};

export type Equipment = {
  readonly id: string;
  readonly name: string;
  readonly subsystemId: string;
  /** 所在頁面：警報文字與預設跳圖使用 */
  readonly floorId: string;
  /** 另外出現的平面圖頁，可為其他子系統；點位總表的內容存在總表本身 */
  readonly placements?: readonly PagePlacement[];
  /** 警報跳到；未設定時為所在頁面 */
  readonly alarmTarget?: AlarmTarget;
  /** 警報位置畫面的攝影機手動調整（攝影機 id） */
  readonly alarmCameras?: {
    readonly include: readonly string[];
    readonly exclude: readonly string[];
  };
  /** 圖控標記的設備圖示；未指定時依子系統預設 */
  readonly icon?: IconKind;
  /** 運轉狀態點位：設備圖示依此點位顯示運轉或停止 */
  readonly runPointId?: string;
  /** 卡片上點位區塊的排列，由上到下各列的點位 id；未調整時為預設排列 */
  readonly cardRows?: CardRows;
  /** 卡片固定顯示在監控頁的平面圖旁 */
  readonly pinned?: boolean;
  /** 消防：此設備為受信總機 */
  readonly firePanel?: boolean;
  /** 能源管理的表：類型與所在通訊模組；模組的每個迴路為一顆表 */
  readonly meter?: {
    readonly kind: MeterKind;
    readonly moduleId: string;
    /** 勾選顯示的項目；未設定時為全部 */
    readonly items?: readonly MeterItemKey[];
    /** 卡片上自選顯示的項目（只影響畫面，不動點位）；未設定時顯示勾選的項目 */
    readonly display?: readonly MeterItemKey[];
  };
};

/** 解碼方式，對應後端 PointDecodingRule。 */
export type Decode =
  | {
      readonly kind: 'bit';
      /** 訊號反向：讀取時 0、1 互換，寫入時送出相反值 */
      readonly invert?: boolean;
    }
  | {
      readonly kind: 'number';
      readonly format: RegisterFormat;
      readonly lowWordFirst: boolean;
      readonly swapBytes: boolean;
      readonly decimals: number;
      readonly multiplier: number;
      /** 小數位取自此位址的值（優先於固定小數位） */
      readonly decimalsSource?: string;
      /** 倍率取自此位址的值（優先於固定倍率） */
      readonly multiplierSource?: string;
      /** 倍率來源的值作為 10 的次方，例如單位代碼 3＝×1000 */
      readonly multiplierPower?: boolean;
      /** 原始值等於此值時不可判定，例如通訊不良時讀到全 FF */
      readonly invalidValue?: number;
    }
  | {
      /** BACnet 類比物件：讀值即工程值，只設定顯示的小數位 */
      readonly kind: 'analog';
      readonly decimals: number;
    }
  | {
      readonly kind: 'registerBit';
      readonly bit: number;
      readonly invert?: boolean;
    }
  | {
      readonly kind: 'codeMap';
      readonly codes: readonly CodeState[];
      /** 代碼輸入與顯示的進位（保存一律為十進位），未設定為 10 */
      readonly codeRadix?: CodeRadix;
    }
  | {
      /** 位元欄位：取暫存器中自起始位元起的數個位元作為一個值，例如消防迴路 2 位元、電梯模式 5 位元 */
      readonly kind: 'bitField';
      readonly startBit: number;
      readonly length: number;
      /** 代碼對照；沒有代碼時以數值顯示 */
      readonly codes: readonly CodeState[];
      readonly codeRadix?: CodeRadix;
    }
  | {
      /** 雙位元組合：起始位址為位元 1，再加第二個位元位址，四種組合各自顯示與警報 */
      readonly kind: 'bitPair';
      readonly secondAddressId: string;
      readonly states: readonly PairState[];
    };

export type Alarm = {
  readonly enabled: boolean;
  readonly condition: AlarmCondition;
  readonly threshold: string;
  readonly text: string;
  readonly level: AlarmLevel;
  /** 此點位具備警報開關：開關由 SCADA 保存，可手動切換或排程；關閉時照常回報狀態但不產生警報 */
  readonly armingSwitch?: boolean;
};

/** 點位自訂的歷史儲存設定；未設定的欄位沿用案場預設。 */
export type PointHistory = {
  /** 固定儲存週期（秒） */
  readonly periodSec?: number;
  /** 數值變化超過此值就立即儲存（點位單位）；0 為不依變化儲存 */
  readonly changeBy?: number;
};

/** 點位：引用起始位址並以解碼方式產生設備的狀態或數值。 */
export type IoPoint = {
  readonly id: string;
  readonly addressId: string;
  readonly equipmentId: string;
  readonly pointName: string;
  /** 卡片圖示磚的圖示；未指定時依解碼方式預設 */
  readonly icon?: IconKind;
  /** 可控制（寫入）；僅 Coil、Holding Register 與 BACnet 輸出、值物件可設定 */
  readonly writable: boolean;
  /** 按鈕式控制：只送出開（1），適用於只接受開的命令，例如燈控模式控制 */
  readonly pulse?: boolean;
  /** 實際值點位：送出控制後依此點位讀到的值確認設備是否實際動作（同設備的唯讀點位） */
  readonly feedbackPointId?: string;
  readonly decode: Decode;
  readonly offText: string;
  readonly onText: string;
  readonly unit: string;
  /** 能源管理的表：此點位代表的量測項目 */
  readonly meterItem?: MeterItemKey;
  readonly alarm: Alarm;
  /** 歷史儲存：未設定的欄位沿用案場預設 */
  readonly history?: PointHistory;
  /** 另外以單點標記放上的平面圖頁，可為任何子系統 */
  readonly placements?: readonly PagePlacement[];
  /** 警報跳到；未設定時沿用設備 */
  readonly alarmTarget?: AlarmTarget;
};

export type IoData = {
  modules: IoModule[];
  addresses: IoAddress[];
  equipment: Equipment[];
  points: IoPoint[];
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

export const formats: readonly RegisterFormat[] = [
  'uint16',
  'int16',
  'uint32',
  'int32',
  'float32',
  'uint64',
  'int64',
  'float64',
  'bcd16',
  'bcd32',
];

/** Coil（0x）、Holding Register（4x）與 BACnet 輸出、值物件可寫入，其餘只能讀取。 */
export const canWrite = (area: Area) =>
  area === 'coil' ||
  area === 'holdingRegister' ||
  objectTypeOf(area)?.writable === true;

/** 實際值設定的說明，例如「實際值：運轉回授」。 */
export function accessSummary(point: IoPoint, data: IoData) {
  if (!point.writable) return '';
  const feedback = data.points.find(
    (item) => item.id === point.feedbackPointId,
  );
  return feedback ? `實際值：${feedback.pointName}` : '無實際值';
}

export const maxBatch = 500;

export const isBitArea = (area: Area) =>
  area === 'coil' || area === 'discreteInput' || area.startsWith('binary');

/** Modbus 16 位元暫存器：需選擇解碼方式，可拆成多個點位。 */
export const isRegister = (area: Area) =>
  area === 'inputRegister' || area === 'holdingRegister';

export const wordsOf = (format: RegisterFormat) =>
  format.endsWith('64') ? 4 : format.endsWith('32') ? 2 : 1;

/** BCD 資料型別：每 4 位元為一位十進位數字。 */
export const isBcd = (format: RegisterFormat) => format.startsWith('bcd');

/** 以 Modbus 參考位址表示：00001、10001、30001、40001，超過 9999 用 6 碼；BACnet 物件為 AI-3。 */
export function formatRef(area: Area, offset: number) {
  if (isBacnetArea(area)) return `${objectTypeOf(area)?.code}-${offset}`;
  const number = offset + 1;
  return `${prefixes[area]}${String(number).padStart(number > 9999 ? 5 : 4, '0')}`;
}

export const addressRef = (item: Pick<IoAddress, 'area' | 'offset'>) =>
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

type NewAddress = Omit<IoAddress, 'id'>;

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
  existing: readonly IoAddress[],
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

export function sortAddresses(list: readonly IoAddress[]) {
  return [...list].sort(
    (a, b) =>
      areaOrder.indexOf(a.area) - areaOrder.indexOf(b.area) ||
      a.offset - b.offset,
  );
}

/** 點位實際使用的位址（數值型別可能跨多個暫存器）；缺少的暫存器回傳 undefined。 */
export function usedAddresses(
  point: IoPoint,
  addresses: readonly IoAddress[],
): (IoAddress | undefined)[] {
  const start = addresses.find((item) => item.id === point.addressId);
  if (!start) return [undefined];
  if (point.decode.kind === 'bitPair') {
    const { secondAddressId } = point.decode;
    return [start, addresses.find((item) => item.id === secondAddressId)];
  }
  const count =
    point.decode.kind === 'number' ? wordsOf(point.decode.format) : 1;
  return Array.from({ length: count }, (_, index) =>
    addresses.find(
      (item) =>
        item.moduleId === start.moduleId &&
        item.area === start.area &&
        item.offset === start.offset + index,
    ),
  );
}

export function pointsOnAddress(addressId: string, data: IoData) {
  return data.points.filter((point) =>
    usedAddresses(point, data.addresses).some((item) => item?.id === addressId),
  );
}

/** 以此位址作為小數位或倍率來源的點位。 */
export function sourceUsers(addressId: string, data: IoData) {
  return data.points.flatMap((point) => {
    if (point.decode.kind !== 'number') return [];
    const roles = [
      point.decode.decimalsSource === addressId ? '小數位來源' : '',
      point.decode.multiplierSource === addressId ? '放大倍率來源' : '',
    ].filter(Boolean);
    return roles.length ? [{ point, role: roles.join('、') }] : [];
  });
}

/** 工程值 = 原始值 × 10^(−小數位) × 倍率；小數位須為 −15–15 的整數。 */
export function engineeringValue(
  raw: number,
  decimals: number,
  multiplier: number,
): number | undefined {
  if (!Number.isFinite(raw) || !Number.isFinite(multiplier)) return undefined;
  if (!Number.isInteger(decimals) || decimals < -15 || decimals > 15)
    return undefined;
  return raw * Math.pow(10, -decimals) * multiplier;
}

/** 檢查點位的位址是否完整、是否與其他點位重疊。 */
export function pointProblem(point: IoPoint, data: IoData): string | undefined {
  const used = usedAddresses(point, data.addresses);
  if (point.decode.kind === 'bitPair') {
    if (!used[0]) return '起始位址不存在';
    if (!used[1]) return '請選擇第二個位元位址';
    if (!isBitArea(used[1].area)) return '第二位址須為 Coil 或 Discrete Input';
  }
  if (used.some((item) => item === undefined)) {
    const start = used[0];
    return start
      ? `${point.decode.kind === 'number' ? point.decode.format : ''} 需要連續 ${used.length} 個暫存器，② 尚未建立 ${formatRef(start.area, start.offset + used.length - 1)}`
      : '起始位址不存在';
  }
  if (point.decode.kind === 'number') {
    for (const [source, label] of [
      [point.decode.decimalsSource, '小數位'],
      [point.decode.multiplierSource, '放大倍率'],
    ] as const) {
      if (source === undefined) continue;
      const address = data.addresses.find((item) => item.id === source);
      if (!address) return `${label}來源位址不存在`;
      if (!isRegister(address.area)) return `${label}來源須為暫存器`;
    }
  }
  if (
    used[0]?.area.startsWith('multiState') &&
    point.decode.kind === 'codeMap' &&
    point.decode.codes.some((row) => Number(row.code) < 1)
  )
    return 'BACnet 多狀態物件的代碼須自 1 起';
  for (const other of data.points) {
    if (other.id === point.id) continue;
    const overlap = usedAddresses(other, data.addresses).some((item) =>
      used.some((mine) => mine?.id === item?.id),
    );
    if (!overlap) continue;
    const mine = bitRange(point.decode);
    const theirs = bitRange(other.decode);
    if (mine && theirs && (mine[1] < theirs[0] || theirs[1] < mine[0]))
      continue;
    const owner = data.equipment.find((item) => item.id === other.equipmentId);
    return `與「${owner?.name ?? ''}」的「${other.pointName}」使用相同位址`;
  }
  return undefined;
}

/** 暫存器位元與位元欄位使用的位元範圍 [起, 迄]；其他解碼方式使用整個位址，回傳 undefined。 */
export function bitRange(decode: Decode): [number, number] | undefined {
  if (decode.kind === 'registerBit') return [decode.bit, decode.bit];
  if (decode.kind === 'bitField')
    return [decode.startBit, decode.startBit + decode.length - 1];
  return undefined;
}

/** 同一暫存器中下一個可放入指定位元數的起始位元；放不下時回傳 0。 */
export function nextFreeBit(
  points: readonly IoPoint[],
  addressId: string,
  length: number,
): number {
  const used = points.flatMap((item) => {
    const range = item.addressId === addressId && bitRange(item.decode);
    return range ? [range] : [];
  });
  for (let start = 0; start + length <= 16; start++) {
    const end = start + length - 1;
    if (used.every(([a, b]) => end < a || b < start)) return start;
  }
  return 0;
}

/** 位元標示，例如「位元 3」「位元 0–1」；非位元解碼回傳空字串。 */
export function bitLabel(decode: Decode): string {
  const range = bitRange(decode);
  if (!range) return '';
  return range[0] === range[1]
    ? `位元 ${range[0]}`
    : `位元 ${range[0]}–${range[1]}`;
}

/** 新增到暫存器的位元點位：起始位元放在下一個可用的位置。 */
export function placeBits(
  decode: Decode,
  points: readonly IoPoint[],
  addressId: string,
): Decode {
  if (decode.kind === 'registerBit')
    return { ...decode, bit: nextFreeBit(points, addressId, 1) };
  if (decode.kind === 'bitField')
    return {
      ...decode,
      startBit: nextFreeBit(points, addressId, decode.length),
    };
  return decode;
}

/** 多狀態點位（代碼對照、雙位元組合、有代碼的位元欄位）的狀態清單；其他點位回傳 undefined。 */
export function multiStates(point: IoPoint): readonly CodeState[] | undefined {
  const { decode } = point;
  if (decode.kind === 'bitPair') return decode.states;
  if (decode.kind === 'codeMap') return decode.codes;
  if (decode.kind === 'bitField' && decode.codes.length) return decode.codes;
  return undefined;
}

/** 代碼對照與位元欄位的代碼進位；其他解碼方式為 10。 */
export const radixOf = (decode: Decode): CodeRadix =>
  (decode.kind === 'codeMap' || decode.kind === 'bitField'
    ? decode.codeRadix
    : undefined) ?? 10;

/** 以數值呈現與判斷警報（高於、低於）的點位：數值解碼與沒有代碼的位元欄位。 */
export const isNumeric = (decode: Decode) =>
  decode.kind === 'number' ||
  decode.kind === 'analog' ||
  (decode.kind === 'bitField' && decode.codes.length === 0);

export function rangeLabel(point: IoPoint, data: IoData) {
  const used = usedAddresses(point, data.addresses);
  const start = used[0];
  if (!start) return '';
  const first = addressRef(start);
  if (point.decode.kind === 'bitPair')
    return used[1] ? `${first}＋${addressRef(used[1])}` : `${first}＋？`;
  const last = formatRef(start.area, start.offset + used.length - 1);
  const range = bitRange(point.decode);
  const bit = !range
    ? ''
    : range[0] === range[1]
      ? `.${range[0]}`
      : `.${range[0]}–${range[1]}`;
  return used.length > 1 ? `${first}–${last}` : `${first}${bit}`;
}

export function decodeSummary(decode: Decode, data?: IoData) {
  const ref = (id: string) => {
    const address = data?.addresses.find((item) => item.id === id);
    return address ? addressRef(address) : '位址';
  };
  switch (decode.kind) {
    case 'bit':
      return decode.invert ? '位元｜反向' : '位元';
    case 'analog':
      return `類比值｜顯示 ${decode.decimals} 位小數`;
    case 'registerBit':
      return `位元 ${decode.bit}${decode.invert ? '｜反向' : ''}`;
    case 'codeMap':
      return `代碼對照（${decode.codes.length} 項）`;
    case 'bitField': {
      const bits = `位元 ${decode.startBit}–${decode.startBit + decode.length - 1}`;
      return decode.codes.length
        ? `${bits}｜代碼對照（${decode.codes.length} 項）`
        : bits;
    }
    case 'bitPair':
      return `雙位元組合（＋${ref(decode.secondAddressId)}）`;
    case 'number':
      return [
        decode.format,
        wordsOf(decode.format) > 1 && decode.lowWordFirst ? '低字組在前' : '',
        decode.swapBytes ? '位元組交換' : '',
        decode.multiplierSource
          ? decode.multiplierPower
            ? `放大倍率 10^${ref(decode.multiplierSource)}`
            : `放大倍率取自 ${ref(decode.multiplierSource)}`
          : decode.multiplier !== 1
            ? `×${decode.multiplier}`
            : '',
        decode.decimalsSource
          ? `小數位取自 ${ref(decode.decimalsSource)}`
          : decode.decimals
            ? `${decode.decimals} 位小數`
            : '',
        decode.invalidValue !== undefined
          ? `無效值 0x${decode.invalidValue.toString(16).toUpperCase()}`
          : '',
      ]
        .filter(Boolean)
        .join('｜');
  }
}

export const emptyAlarm: Alarm = {
  enabled: false,
  condition: 'on',
  threshold: '',
  text: '',
  level: '一般',
};

export type NumberDecode = Extract<Decode, { kind: 'number' }>;

export const defaultNumber: NumberDecode = {
  kind: 'number',
  format: 'uint16',
  lowWordFirst: false,
  swapBytes: false,
  decimals: 0,
  multiplier: 1,
};

const isBitLike = (decode: Decode) =>
  decode.kind === 'bit' || decode.kind === 'registerBit';

const defaultCondition = (decode: Decode): AlarmCondition =>
  isBitLike(decode) ? 'on' : isNumeric(decode) ? 'high' : 'code';

export function newPoint(
  address: IoAddress,
  equipmentId: string,
  decode: Decode,
): IoPoint {
  const bitLike = isBitLike(decode);
  return {
    id: crypto.randomUUID(),
    addressId: address.id,
    equipmentId,
    pointName: address.note,
    writable: false,
    decode,
    offText: bitLike ? '關' : '',
    onText: bitLike ? '開' : '',
    unit: '',
    alarm: {
      ...emptyAlarm,
      condition: defaultCondition(decode),
    },
  };
}

/**
 * 更換點位的位址，點位 ID、名稱與單位不變。解碼方式相同時保留原解碼，否則改用新解碼；
 * 數值、數位與多狀態之間變更時，警報條件改為新類型的預設。
 */
export function replaceAddress(
  point: IoPoint,
  address: IoAddress,
  decode: Decode,
): IoPoint {
  const next = point.decode.kind === decode.kind ? point.decode : decode;
  const writable =
    point.writable && canWrite(address.area) && next.kind !== 'bitField';
  const condition = defaultCondition(next);
  const needsTexts = isBitLike(next) && !point.offText && !point.onText;
  return {
    ...point,
    addressId: address.id,
    decode: next,
    writable,
    feedbackPointId: writable ? point.feedbackPointId : undefined,
    ...(needsTexts ? { offText: '關', onText: '開' } : {}),
    alarm:
      condition === defaultCondition(point.decode)
        ? point.alarm
        : { ...point.alarm, condition, threshold: '' },
  };
}

export function alarmSummary(point: IoPoint) {
  const { alarm } = point;
  if (!alarm.enabled) return '';
  const states = multiStates(point);
  if (states)
    return states
      .flatMap((row) => (row.level ? [`${row.level}｜${row.text}`] : []))
      .join('、');
  const when =
    alarm.condition === 'on'
      ? point.onText || '1'
      : alarm.condition === 'off'
        ? point.offText || '0'
        : alarm.condition === 'code'
          ? `代碼 ${alarm.threshold}（${point.decode.kind === 'codeMap' ? (point.decode.codes.find((c) => c.code === alarm.threshold)?.text ?? '') : ''}）`
          : `${alarm.condition === 'low' ? '低於' : '高於'} ${alarm.threshold}${point.unit}`;
  return `${alarm.level}｜${when}｜${alarm.text}`;
}

const severity: readonly AlarmLevel[] = ['重大', '一般', '提示'];

/** 點位警報等級；雙位元組合取各組合中最高的等級，沒有設定等級時回傳 undefined。 */
export function alarmLevelOf(point: IoPoint): AlarmLevel | undefined {
  if (!point.alarm.enabled) return undefined;
  const states = multiStates(point);
  if (!states) return point.alarm.level;
  const set = new Set(states.map((row) => row.level));
  return severity.find((level) => set.has(level));
}

export function moduleStatus(module: IoModule, data: IoData): LinkStatus {
  const ids = new Set(
    data.addresses
      .filter((item) => item.moduleId === module.id)
      .map((item) => item.id),
  );
  const count = data.points.filter((item) => ids.has(item.addressId)).length;
  return aggregateStatus([
    module.online ? { good: count, lost: 0 } : { good: 0, lost: count },
  ]);
}

export function equipmentStatus(equipmentId: string, data: IoData): LinkStatus {
  return aggregateStatus(
    data.points
      .filter((item) => item.equipmentId === equipmentId)
      .map((item) => {
        const address = data.addresses.find((a) => a.id === item.addressId);
        const online = data.modules.find(
          (m) => m.id === address?.moduleId,
        )?.online;
        return online ? { good: 1, lost: 0 } : { good: 0, lost: 1 };
      }),
  );
}

/** 移除點位，並清除以它作為實際值的可控制點位設定。 */
export function removePoint(data: IoData, pointId: string): IoData {
  return {
    ...data,
    equipment: data.equipment.map((item) =>
      item.runPointId === pointId ? { ...item, runPointId: undefined } : item,
    ),
    points: data.points
      .filter((item) => item.id !== pointId)
      .map((item) =>
        item.feedbackPointId === pointId
          ? { ...item, feedbackPointId: undefined }
          : item,
      ),
  };
}

/** 移除前的確認訊息，說明會受影響的實際值設定。 */
export function removeConfirmText(data: IoData, point: IoPoint) {
  const dependents = data.points.filter(
    (item) => item.feedbackPointId === point.id,
  );
  return (
    `確定移除點位「${point.pointName || '（未命名）'}」？通訊位址會保留為未使用。` +
    (dependents.length
      ? `
「${dependents.map((item) => item.pointName).join('」、「')}」以它作為實際值，將改為無實際值。`
      : '')
  );
}

/** 依訊號反向設定，將原始位元值換算為邏輯值（寫入時同樣適用）。 */
export function logicalBit(raw: 0 | 1, invert = false): 0 | 1 {
  return invert ? (raw === 1 ? 0 : 1) : raw;
}
