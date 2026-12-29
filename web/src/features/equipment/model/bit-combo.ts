import type { IconKind, IconState } from '@/shared/floor-plan';
import {
  isBitArea,
  sortAddresses,
  type Address,
} from '@/features/communication';
import { multiStates } from './point-decoding';
import { pointsOnAddress } from './point-usage';
import {
  type AlarmLevel,
  type CodeState,
  type EquipmentData,
  type Point,
} from './equipment';

/**
 * 多位元組合：2–8 個位元位址合成一個唯讀點位，例如 ATS 的台電側與發電機側到位回授、
 * 以 DI 回報樓層的電梯。代碼為位元 1、位元 2…依序排列的字串，位元 1 為點位的起始位址且是最高位。
 */
export const minBits = 2;
export const maxBits = 8;

/** 「101（代碼 5）」：組合位元與代碼並列。 */
export const comboValueLabel = (code: string) =>
  `${code}（代碼 ${parseInt(code, 2)}）`;

export const comboBitsLabel = (code: string) =>
  [...code].map((bit, index) => `位元 ${index + 1}＝${bit}`).join('、');

type PairCode = '10' | '01' | '00' | '11';
type Preset = Record<PairCode, [string, AlarmLevel | undefined]>;
const pairCodes: readonly PairCode[] = ['10', '01', '00', '11'];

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

const statesOf = (preset: Preset): CodeState[] =>
  pairCodes.map((code) => ({
    code,
    text: preset[code][0],
    level: preset[code][1],
  }));

const presetFor = (icon: IconKind | undefined) =>
  (icon && iconPresets[icon]) || genericPreset;

export const emptyState = (code: string): CodeState => ({
  code,
  text: `組合 ${code}`,
});

const allCodes = (width: number) =>
  Array.from({ length: 2 ** width }, (_, value) =>
    value.toString(2).padStart(width, '0'),
  );

/** 下一個可加入的組合：先取只有一個位元為 1 者（各位元各代表一個狀態），再依代碼順序。 */
export function nextComboCode(used: readonly string[], width: number) {
  const oneHot = Array.from({ length: width }, (_, index) =>
    (1 << (width - 1 - index)).toString(2).padStart(width, '0'),
  );
  return [...oneHot, ...allCodes(width)].find((code) => !used.includes(code));
}

/**
 * 位元 index + 2 可選的位址：同模組的位元位址，未被其他點位使用，也不是本點位的其他位元。
 */
export function comboCandidates(
  point: Point,
  data: EquipmentData,
  index: number,
): Address[] {
  const start = data.addresses.find((item) => item.id === point.addressId);
  if (!start) return [];
  const chosen =
    point.decode.kind === 'bitCombo'
      ? point.decode.otherAddressIds.filter((_, i) => i !== index)
      : [];
  return sortAddresses(
    data.addresses.filter(
      (item) =>
        item.moduleId === start.moduleId &&
        isBitArea(item.area) &&
        item.id !== start.id &&
        !chosen.includes(item.id) &&
        pointsOnAddress(item.id, data).every((other) => other.id === point.id),
    ),
  );
}

/** 依序往後挑下一個可用的位元位址；同區段的後續位址優先，沒有可用位址時留白。 */
function nextAddress(point: Point, data: EquipmentData, index: number) {
  if (point.decode.kind !== 'bitCombo') return '';
  const previous = data.addresses.find(
    (item) =>
      item.id ===
      (index === 0
        ? point.addressId
        : point.decode.kind === 'bitCombo' &&
          point.decode.otherAddressIds[index - 1]),
  );
  const candidates = comboCandidates(point, data, index);
  return (
    (
      candidates.find(
        (item) => item.area === previous?.area && item.offset > previous.offset,
      ) ?? candidates[0]
    )?.id ?? ''
  );
}

/**
 * 調整位元數（2–8）。2–3 個位元預列全部組合；4 個以上由工程人員加入需要的組合，
 * 在 4 個以上之間增減位元時保留已加入的組合（新增的位元為 0）。
 */
export function setComboWidth(
  point: Point,
  data: EquipmentData,
  width: number,
): Point {
  if (point.decode.kind !== 'bitCombo') return point;
  const next = Math.min(maxBits, Math.max(minBits, width));
  const previous = point.decode.otherAddressIds.length + 1;
  if (next === previous) return point;
  let result: Point = {
    ...point,
    decode: {
      ...point.decode,
      otherAddressIds: point.decode.otherAddressIds.slice(0, next - 1),
    },
  };
  for (let index = previous - 1; index < next - 1; index++) {
    const id = nextAddress(result, data, index);
    if (result.decode.kind === 'bitCombo')
      result = {
        ...result,
        decode: {
          ...result.decode,
          otherAddressIds: [...result.decode.otherAddressIds, id],
        },
      };
  }
  if (result.decode.kind !== 'bitCombo') return result;
  let states: CodeState[];
  if (next === 2) states = statesOf(presetFor(point.icon));
  else if (next === 3) states = allCodes(3).map(emptyState);
  else if (previous >= 4) {
    const seen = new Set<string>();
    states = point.decode.states.flatMap((item) => {
      const code = item.code.padEnd(next, '0').slice(0, next);
      if (seen.has(code)) return [];
      seen.add(code);
      return [{ ...item, code }];
    });
  } else states = [emptyState(nextComboCode([], next) ?? '')];
  return { ...result, decode: { ...result.decode, states } };
}

/** 單一位元點位改為多位元組合（預設 2 個位元）；組合點位只能讀取。 */
export function toBitCombo(point: Point, data: EquipmentData): Point {
  const combo: Point = {
    ...point,
    writable: false,
    feedbackPointId: undefined,
    decode: {
      kind: 'bitCombo',
      otherAddressIds: [],
      states: statesOf(presetFor(point.icon)),
    },
    alarm: { ...point.alarm, condition: 'code', threshold: '' },
  };
  return {
    ...combo,
    decode: {
      kind: 'bitCombo',
      otherAddressIds: [nextAddress(combo, data, 0)],
      states: statesOf(presetFor(point.icon)),
    },
  };
}

/** 多位元組合改回單一位元，保留起始位址。 */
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
export function comboAlarmLevel(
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

/** 有組合外觀的圖示（目前為 2 個位元的 ATS）依代碼取得圖示狀態；其他回傳 undefined。 */
export function comboIconState(
  kind: IconKind,
  code: string,
): IconState | undefined {
  return kind === 'ats' ? atsStates[code as PairCode] : undefined;
}

/**
 * 更換點位圖示時要帶入的組合狀態：2 個位元且目前狀態為通用預設或上一個圖示帶入的內容時，
 * 改為新圖示的預設；工程人員自訂過的狀態不變（回傳 undefined）。
 */
export function comboStatesForIcon(
  next: IconKind | undefined,
  prev: IconKind | undefined,
  states: readonly CodeState[],
): CodeState[] | undefined {
  if (states.some((item) => item.code.length !== 2)) return undefined;
  const target = presetFor(next);
  const same = (preset: Preset) =>
    states.every(
      (item) =>
        preset[item.code as PairCode][0] === item.text &&
        preset[item.code as PairCode][1] === item.level,
    );
  if (!same(genericPreset) && !same(presetFor(prev))) return undefined;
  return target === presetFor(prev) && same(target)
    ? undefined
    : statesOf(target);
}
