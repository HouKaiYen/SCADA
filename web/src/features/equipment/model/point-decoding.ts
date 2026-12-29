import type { Point, EquipmentData, Decoding, CodeState } from './equipment';
import { usedAddresses } from './point-usage';
import {
  isBitArea,
  formatRef,
  isRegister,
  addressRef,
  wordsOf,
} from '@/features/communication';
import type { CodeRadix } from './code-radix';

/** 檢查點位的位址是否完整、是否與其他點位重疊。 */
export function pointProblem(
  point: Point,
  data: EquipmentData,
): string | undefined {
  const used = usedAddresses(point, data.addresses);
  if (point.decode.kind === 'bitCombo') {
    if (!used[0]) return '起始位址不存在';
    const missing = used.findIndex((item) => !item);
    if (missing > 0) return `請選擇位元 ${missing + 1} 位址`;
    const register = used.findIndex((item) => !isBitArea(item!.area));
    if (register >= 0)
      return `位元 ${register + 1} 須為 Coil 或 Discrete Input`;
    if (new Set(used.map((item) => item!.id)).size !== used.length)
      return '位元位址不可重複';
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
export function bitRange(decode: Decoding): [number, number] | undefined {
  if (decode.kind === 'registerBit') return [decode.bit, decode.bit];
  if (decode.kind === 'bitField')
    return [decode.startBit, decode.startBit + decode.length - 1];
  return undefined;
}

/** 同一暫存器中下一個可放入指定位元數的起始位元；放不下時回傳 0。 */
export function nextFreeBit(
  points: readonly Point[],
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
export function bitLabel(decode: Decoding): string {
  const range = bitRange(decode);
  if (!range) return '';
  return range[0] === range[1]
    ? `位元 ${range[0]}`
    : `位元 ${range[0]}–${range[1]}`;
}

/** 新增到暫存器的位元點位：起始位元放在下一個可用的位置。 */
export function placeBits(
  decode: Decoding,
  points: readonly Point[],
  addressId: string,
): Decoding {
  if (decode.kind === 'registerBit')
    return { ...decode, bit: nextFreeBit(points, addressId, 1) };
  if (decode.kind === 'bitField')
    return {
      ...decode,
      startBit: nextFreeBit(points, addressId, decode.length),
    };
  return decode;
}

/** 多狀態點位（代碼對照、多位元組合、有代碼的位元欄位）的狀態清單；其他點位回傳 undefined。 */
export function multiStates(point: Point): readonly CodeState[] | undefined {
  const { decode } = point;
  if (decode.kind === 'bitCombo') return decode.states;
  if (decode.kind === 'codeMap') return decode.codes;
  if (decode.kind === 'bitField' && decode.codes.length) return decode.codes;
  return undefined;
}

/** 代碼對照與位元欄位的代碼進位；其他解碼方式為 10。 */
export const radixOf = (decode: Decoding): CodeRadix =>
  (decode.kind === 'codeMap' || decode.kind === 'bitField'
    ? decode.codeRadix
    : undefined) ?? 10;

/** 以數值呈現與判斷警報（高於、低於）的點位：數值解碼與沒有代碼的位元欄位。 */
export const isNumeric = (decode: Decoding) =>
  decode.kind === 'number' ||
  decode.kind === 'analog' ||
  (decode.kind === 'bitField' && decode.codes.length === 0);

export function rangeLabel(point: Point, data: EquipmentData) {
  const used = usedAddresses(point, data.addresses);
  const start = used[0];
  if (!start) return '';
  const first = addressRef(start);
  if (point.decode.kind === 'bitCombo')
    return used.map((item) => (item ? addressRef(item) : '？')).join('＋');
  const last = formatRef(start.area, start.offset + used.length - 1);
  const range = bitRange(point.decode);
  const bit = !range
    ? ''
    : range[0] === range[1]
      ? `.${range[0]}`
      : `.${range[0]}–${range[1]}`;
  return used.length > 1 ? `${first}–${last}` : `${first}${bit}`;
}

export function decodeSummary(decode: Decoding, data?: EquipmentData) {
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
    case 'bitCombo':
      return `多位元組合（${decode.otherAddressIds.map((id) => `＋${ref(id)}`).join('')}）`;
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
