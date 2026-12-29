import type { Alarm, Decoding, AlarmCondition, Point } from './equipment';
import {
  defaultConversion,
  type Address,
  canWrite,
} from '@/features/communication';
import { isNumeric } from './point-decoding';

export const emptyAlarm: Alarm = {
  enabled: false,
  condition: 'on',
  threshold: '',
  text: '',
  level: '一般',
};

export type NumberDecoding = Extract<Decoding, { kind: 'number' }>;

export const defaultNumber: NumberDecoding = {
  kind: 'number',
  ...defaultConversion,
};

const isBitLike = (decode: Decoding) =>
  decode.kind === 'bit' || decode.kind === 'registerBit';

const defaultCondition = (decode: Decoding): AlarmCondition =>
  isBitLike(decode) ? 'on' : isNumeric(decode) ? 'high' : 'code';

export function newPoint(
  address: Address,
  equipmentId: string,
  decode: Decoding,
): Point {
  const bitLike = isBitLike(decode);
  return {
    id: crypto.randomUUID(),
    addressId: address.id,
    equipmentId,
    pointName: address.note,
    // 位址可寫入（Coil、Holding Register 等）時預設可控制；位元欄位與雙位元組合不能控制
    writable:
      canWrite(address.area) &&
      decode.kind !== 'bitField' &&
      decode.kind !== 'bitCombo',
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
  point: Point,
  address: Address,
  decode: Decoding,
): Point {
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
