import { isBacnetArea } from './bacnet-objects';
import {
  formatRef,
  formats,
  isBcd,
  isBitArea,
  isRegister,
  wordsOf,
  type IoAddress,
  type IoData,
  type NumberDecode,
  type RegisterFormat,
} from './io';
import { explainRegisters, hex4 } from './number-decode';
import { liveValue, type LiveReadings } from './simulation';

/** 讀取失敗的原因。 */
export type ReadFault =
  | { readonly kind: 'timeout' }
  | { readonly kind: 'exception'; readonly code: number }
  | { readonly kind: 'offline' };

/** 一個通訊位址最近一次的讀取結果：原始值（位元 0／1、暫存器 0–65535、BACnet 讀值）或失敗原因。 */
export type AddressReading =
  { readonly value: number } | { readonly fault: ReadFault };

export type AddressReadings = Readonly<Record<string, AddressReading>>;

const exceptionNames: Record<number, string> = {
  1: '不支援的功能碼',
  2: '位址不存在',
  3: '資料值不合法',
  4: '設備故障',
};

export function faultText(fault: ReadFault): string {
  switch (fault.kind) {
    case 'timeout':
      return '逾時未回應';
    case 'offline':
      return '模組離線';
    case 'exception':
      return `例外碼 ${String(fault.code).padStart(2, '0')} ${exceptionNames[fault.code] ?? ''}`.trim();
  }
}

/** 原始值的顯示文字：暫存器為 16 進位，位元為 0／1，BACnet 物件為讀值。 */
export function readingText(
  address: Pick<IoAddress, 'area'>,
  reading: AddressReading,
): string {
  if ('fault' in reading) return faultText(reading.fault);
  if (isRegister(address.area)) return hex4(reading.value);
  return String(reading.value);
}

/** 換算表的四種順序組合。 */
export const byteOrders = [
  { label: '原樣', order: { lowWordFirst: false, swapBytes: false } },
  { label: '低字組在前', order: { lowWordFirst: true, swapBytes: false } },
  { label: '位元組交換', order: { lowWordFirst: false, swapBytes: true } },
  { label: '兩者', order: { lowWordFirst: true, swapBytes: true } },
] as const;

export type ByteOrder = (typeof byteOrders)[number]['order'];

/** 換算表的一格：換算值（undefined 為不可判定），或 16 位元型別不適用字組順序。 */
export type ConversionCell =
  { readonly value: number | undefined } | { readonly notApplicable: true };

export type ConversionRow = {
  readonly format: RegisterFormat;
  /** 所需的後續暫存器缺少或讀取失敗時的說明；此時不換算 */
  readonly missing?: string;
  readonly cells: readonly ConversionCell[];
};

/**
 * 以此暫存器為起點，依每種資料型別往後取所需的暫存器，列出四種順序組合的換算值；
 * 未套用小數位、倍率與無效值。
 */
export function conversionTable(
  address: IoAddress,
  addresses: readonly IoAddress[],
  readings: AddressReadings,
) {
  const at = (index: number) => {
    const offset = address.offset + index;
    const found = addresses.find(
      (item) =>
        item.moduleId === address.moduleId &&
        item.area === address.area &&
        item.offset === offset,
    );
    return { ref: formatRef(address.area, offset), found };
  };
  const window = [0, 1, 2, 3].map((index) => {
    const { ref, found } = at(index);
    const reading = found ? readings[found.id] : undefined;
    if (!found) return { ref, missing: `缺 ${ref}` };
    if (!reading || 'fault' in reading)
      return { ref, missing: `${ref} 讀取失敗` };
    return { ref, value: reading.value };
  });
  const rows: ConversionRow[] = formats.map((format) => {
    const words = window.slice(0, wordsOf(format));
    const gap = words.find((item) => item.missing !== undefined);
    if (gap) return { format, missing: gap.missing, cells: [] };
    const registers = words.map((item) => item.value ?? 0);
    return {
      format,
      cells: byteOrders.map(({ order }) =>
        words.length === 1 && order.lowWordFirst
          ? { notApplicable: true as const }
          : {
              value: explainRegisters(registers, {
                kind: 'number',
                format,
                ...order,
                decimals: 0,
                multiplier: 1,
              }).value,
            },
      ),
    };
  });
  const registers: { ref: string; text: string }[] = [];
  for (const item of window) {
    if (item.value === undefined) break;
    registers.push({ ref: item.ref, text: hex4(item.value) });
  }
  return { registers, rows };
}

/** 依解碼方式把工程值反推為依位址順序的暫存器值（預覽版示範讀值用）。 */
export function encodeRegisters(value: number, decode: NumberDecode): number[] {
  const count = wordsOf(decode.format);
  const bits = BigInt(16 * count);
  const multiplier = decode.multiplierSource ? 1 : decode.multiplier;
  const raw = value / (Math.pow(10, -decode.decimals) * multiplier);
  let combined: bigint;
  if (decode.format === 'float32') {
    const view = new DataView(new ArrayBuffer(4));
    view.setFloat32(0, raw);
    combined = BigInt(view.getUint32(0));
  } else if (decode.format === 'float64') {
    const view = new DataView(new ArrayBuffer(8));
    view.setFloat64(0, raw);
    combined = view.getBigUint64(0);
  } else if (isBcd(decode.format)) {
    combined = BigInt(`0x${Math.max(0, Math.round(raw))}`);
  } else {
    const integer = BigInt(Math.round(raw));
    combined = integer < 0n ? (1n << bits) + integer : integer;
  }
  combined &= (1n << bits) - 1n;
  let words = Array.from({ length: count }, (_, index) =>
    Number((combined >> BigInt(16 * (count - 1 - index))) & 0xffffn),
  );
  if (decode.lowWordFirst) words = words.reverse();
  if (decode.swapBytes)
    words = words.map((word) => ((word & 0xff) << 8) | (word >> 8));
  return words;
}

/** 由位址 ID 產生固定的雜湊，讓未使用位址的示範讀值每次相同。 */
function hash(text: string) {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
}

/**
 * 預覽版的位址讀值：已綁點位的位址由示範工程值反推，未使用的位址為固定假值；
 * 模組離線時全部為讀取失敗，再套用指定的讀取失敗。正式版由後端診斷讀取取得。
 */
export function demoAddressReadings(
  data: IoData,
  live: LiveReadings,
  faults: Readonly<Record<string, ReadFault>> = {},
): AddressReadings {
  const values = new Map<string, number>();
  const byPosition = new Map(
    data.addresses.map((item) => [
      `${item.moduleId}|${item.area}|${item.offset}`,
      item,
    ]),
  );
  const or = (addressId: string, value: number) =>
    values.set(addressId, (values.get(addressId) ?? 0) | value);

  for (const point of data.points) {
    const address = data.addresses.find((item) => item.id === point.addressId);
    if (!address) continue;
    const { decode } = point;
    const reading = liveValue(point, live);
    switch (decode.kind) {
      case 'bit':
        values.set(address.id, Number(reading ?? 0) === 1 ? 1 : 0);
        break;
      case 'registerBit':
        if (Number(reading ?? 0) === 1) or(address.id, 1 << decode.bit);
        break;
      case 'bitField':
        or(address.id, Number(reading ?? 0) << decode.startBit);
        break;
      case 'codeMap':
        or(address.id, Number(reading ?? decode.codes[0]?.code ?? 0));
        break;
      case 'analog':
        values.set(address.id, Number(reading ?? 0));
        break;
      case 'bitPair': {
        const [first = '0', second = '0'] = String(reading ?? '00');
        values.set(address.id, first === '1' ? 1 : 0);
        values.set(decode.secondAddressId, second === '1' ? 1 : 0);
        break;
      }
      case 'number':
        // 沒有示範讀值時以固定的假工程值代替，換算表才有內容可對照
        encodeRegisters(
          Number(reading ?? (hash(point.id) % 5000) / 10),
          decode,
        ).forEach((word, index) => {
          const target = byPosition.get(
            `${address.moduleId}|${address.area}|${address.offset + index}`,
          );
          if (target) values.set(target.id, word);
        });
        break;
    }
  }

  const online = new Map(data.modules.map((item) => [item.id, item.online]));
  return Object.fromEntries(
    data.addresses.map((item): [string, AddressReading] => {
      const fault =
        online.get(item.moduleId) === false
          ? ({ kind: 'offline' } as const)
          : faults[item.id];
      if (fault) return [item.id, { fault }];
      const known = values.get(item.id);
      if (known !== undefined) return [item.id, { value: known }];
      const seed = hash(item.id);
      const value =
        isBitArea(item.area) || isBacnetArea(item.area)
          ? seed % 2
          : seed % 4 === 0
            ? seed & 0xff
            : 0;
      return [item.id, { value }];
    }),
  );
}
