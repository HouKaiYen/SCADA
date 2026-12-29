import {
  objectTypes,
  areaNames,
  type Address,
  type Area,
} from '@/features/communication';
import {
  emptyAlarm,
  fromPointBody,
  toPointBody,
  type Decoding,
  type Point,
} from '@/features/equipment';

/**
 * 由現有設備帶入的其他設定，內容與設備點位相同。解碼用到的位址以「區段:第 1 迴路位址」表示，
 * 實際值點位以點位表的順序表示。
 */
export type TemplatePointSettings = Pick<
  Point,
  'decode' | 'offText' | 'onText' | 'icon' | 'pulse' | 'history'
> & {
  /** 有開啟的警報；文字空白時依新設備產生 */
  readonly alarm?: Point['alarm'];
  /** true 表示全部來源隨迴路位移，指定欄位時只有該來源位移，省略時全部共用 */
  readonly sourcesPerLoop?: true | SourceKey;
  /** 設備的運轉狀態點位 */
  readonly run?: true;
  /** 實際值點位在點位表中的順序，由 0 開始 */
  readonly feedback?: number;
};

export type Place = Pick<Address, 'area' | 'offset'>;

const areas = new Set<string>([
  ...Object.keys(areaNames),
  ...objectTypes.map((item) => item.area),
]);

export const placeKey = ({ area, offset }: Place) => `${area}:${offset}`;

export function parsePlace(key: string): Place | undefined {
  const [area, offset] = key.split(':');
  return areas.has(area) && /^\d+$/.test(offset ?? '')
    ? { area: area as Area, offset: Number(offset) }
    : undefined;
}

/** 組合位元另外使用的位址。 */
export const comboIds = (decode: Decoding): readonly string[] =>
  decode.kind === 'bitCombo' ? decode.otherAddressIds : [];

/** 小數位與倍率的來源位址。 */
export const sourceKeys = ['decimalsSource', 'multiplierSource'] as const;
type SourceKey = (typeof sourceKeys)[number];
export const shiftsSource = (
  rule: TemplatePointSettings['sourcesPerLoop'],
  key: SourceKey,
) => rule === true || rule === key;

export const sourceIds = (decode: Decoding): string[] =>
  decode.kind === 'number'
    ? [decode.decimalsSource, decode.multiplierSource].filter(
        (id) => id !== undefined,
      )
    : [];

/** 換掉解碼用到的位址識別碼；來源回傳 undefined 時不使用來源。 */
export function mapPlaces(
  decode: Decoding,
  combo: (id: string) => string,
  source: (id: string, key: SourceKey) => string | undefined,
): Decoding {
  if (decode.kind === 'bitCombo')
    return { ...decode, otherAddressIds: decode.otherAddressIds.map(combo) };
  if (decode.kind !== 'number') return decode;
  const { decimalsSource, multiplierSource, ...rest } = decode;
  const decimals = decimalsSource && source(decimalsSource, 'decimalsSource');
  const multiplier =
    multiplierSource && source(multiplierSource, 'multiplierSource');
  return {
    ...rest,
    ...(decimals && { decimalsSource: decimals }),
    ...(multiplier && { multiplierSource: multiplier }),
  };
}

const bodyKeys = [
  'decode',
  'states',
  'codeRadix',
  'icon',
  'offText',
  'onText',
  'pulse',
  'history',
  'alarm',
];

/** 設定檔檔案與伺服器保存的內容，欄位與發布設備點位相同。 */
export function toSettingsBody({
  alarm = emptyAlarm,
  sourcesPerLoop,
  run,
  feedback,
  ...settings
}: TemplatePointSettings): Record<string, unknown> {
  const body = toPointBody({
    ...settings,
    alarm,
    id: '',
    addressId: '',
    equipmentId: '',
    pointName: '',
    unit: '',
    writable: false,
  });
  return {
    ...Object.fromEntries(
      bodyKeys.map((key) => [key, body[key]]).filter(([, value]) => value),
    ),
    ...(sourcesPerLoop && { sourcesPerLoop }),
    ...(run && { run }),
    ...(feedback !== undefined && { feedback }),
  };
}

const modes = new Set<unknown>([
  'direct',
  'registerBit',
  'registers',
  'codeMap',
  'bitField',
  'bitCombo',
  'analog',
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** 讀取其他設定；內容不正確時為 undefined。 */
export function fromSettingsBody(
  value: unknown,
): TemplatePointSettings | undefined {
  if (!isRecord(value) || !isRecord(value.decode)) return undefined;
  if (!modes.has(value.decode.mode)) return undefined;
  const { decode, offText, onText, icon, pulse, history, alarm } =
    fromPointBody(value, '');
  if ([...comboIds(decode), ...sourceIds(decode)].some((id) => !parsePlace(id)))
    return undefined;
  const { feedback } = value;
  return {
    decode,
    offText,
    onText,
    ...(icon && { icon }),
    ...(pulse && { pulse }),
    ...(history && { history }),
    ...(alarm.enabled && { alarm }),
    ...((value.sourcesPerLoop === true ||
      value.sourcesPerLoop === 'decimalsSource' ||
      value.sourcesPerLoop === 'multiplierSource') && {
      sourcesPerLoop: value.sourcesPerLoop,
    }),
    ...(value.run === true && { run: true }),
    ...(typeof feedback === 'number' && { feedback }),
  };
}
