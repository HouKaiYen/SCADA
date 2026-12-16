import type { IconKind, IconState } from '@/shared/floor-plan';
import {
  isBitArea,
  sortAddresses,
  type Address,
} from '@/features/communication';
import {
  multiStates,
  pointsOnAddress,
  type AlarmLevel,
  type EquipmentData,
  type Point,
  type PairCode,
  type PairState,
} from './equipment';

/**
 * 雙位元組合：兩個位元位址合成一個點位，例如 ATS 的台電側與發電機側到位回授。
 * 代碼為「位元 1 位元 2」，位元 1 為點位的起始位址、位元 2 為第二位址。
 */
export const pairCodes: readonly PairCode[] = ['10', '01', '00', '11'];

export const pairCodeLabel = (code: PairCode) =>
  `位元 1＝${code[0]}、位元 2＝${code[1]}`;

type Preset = Record<PairCode, [string, AlarmLevel | undefined]>;

const genericPreset: Preset = {
  '10': ['位元 1 到位', undefined],
  '01': ['位元 2 到位', undefined],
  '00': ['無到位回授', '一般'],
  '11': ['兩側皆有回授', '一般'],
};

/** 有雙位元組合狀態的圖示：選用時帶入的狀態文字與警報等級。 */
const iconPresets: Partial<Record<IconKind, Preset>> = {
  ats: {
    '10': ['台電供電', undefined],
    '01': ['發電機供電', '一般'],
    '00': ['無到位回授', '重大'],
    '11': ['兩側皆有回授', '重大'],
  },
};

const statesOf = (preset: Preset): PairState[] =>
  pairCodes.map((code) => ({
    code,
    text: preset[code][0],
    level: preset[code][1],
  }));

const presetFor = (icon: IconKind | undefined) =>
  (icon && iconPresets[icon]) || genericPreset;

/** 可作為第二位元的位址：同模組的位元位址，未被其他點位使用。 */
export function pairCandidates(point: Point, data: EquipmentData): Address[] {
  const start = data.addresses.find((item) => item.id === point.addressId);
  if (!start) return [];
  return sortAddresses(
    data.addresses.filter(
      (item) =>
        item.moduleId === start.moduleId &&
        isBitArea(item.area) &&
        item.id !== start.id &&
        pointsOnAddress(item.id, data).every((other) => other.id === point.id),
    ),
  );
}

/** 單一位元點位改為雙位元組合：第二位元預設為下一個可用位址；組合點位只能讀取。 */
export function toBitPair(point: Point, data: EquipmentData): Point {
  const start = data.addresses.find((item) => item.id === point.addressId);
  const candidates = pairCandidates(point, data);
  const second =
    candidates.find(
      (item) => item.area === start?.area && item.offset > start.offset,
    ) ?? candidates[0];
  return {
    ...point,
    writable: false,
    feedbackPointId: undefined,
    decode: {
      kind: 'bitPair',
      secondAddressId: second?.id ?? '',
      states: statesOf(presetFor(point.icon)),
    },
    alarm: { ...point.alarm, condition: 'code', threshold: '' },
  };
}

/** 雙位元組合改回單一位元，保留起始位址。 */
export function toSingleBit(point: Point): Point {
  return {
    ...point,
    decode: { kind: 'bit' },
    offText: '關',
    onText: '開',
    alarm: { ...point.alarm, condition: 'on', threshold: '' },
  };
}

/** 目前代碼對應的警報等級；未設定等級的狀態不產生警報。 */
export function pairAlarmLevel(
  point: Point,
  code: string,
): AlarmLevel | undefined {
  return multiStates(point)?.find((item) => item.code === code)?.level;
}

const atsStates: Record<PairCode, IconState> = {
  '10': 'ats-normal',
  '01': 'ats-backup',
  '00': 'ats-no-feedback',
  '11': 'ats-dual-feedback',
};

/** 有組合外觀的圖示（目前為 ATS）依代碼取得圖示狀態；其他圖示回傳 undefined。 */
export function pairIconState(
  kind: IconKind,
  code: string,
): IconState | undefined {
  return kind === 'ats' ? atsStates[code as PairCode] : undefined;
}

/**
 * 更換點位圖示時要帶入的組合狀態：目前狀態為通用預設或上一個圖示帶入的內容時，
 * 改為新圖示的預設；工程人員自訂過的狀態不變（回傳 undefined）。
 */
export function pairStatesForIcon(
  next: IconKind | undefined,
  prev: IconKind | undefined,
  states: readonly PairState[],
): PairState[] | undefined {
  const target = presetFor(next);
  const same = (preset: Preset) =>
    states.every(
      (item) =>
        preset[item.code][0] === item.text &&
        preset[item.code][1] === item.level,
    );
  if (!same(genericPreset) && !same(presetFor(prev))) return undefined;
  return target === presetFor(prev) && same(target)
    ? undefined
    : statesOf(target);
}
