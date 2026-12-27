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

/** 浮點型別：設備回傳的就是實際值，通常不需小數位換算。 */
export const isFloat = (format: RegisterFormat) => format.startsWith('float');

export const wordsOf = (format: RegisterFormat) =>
  format.endsWith('64') ? 4 : format.endsWith('32') ? 2 : 1;

/** BCD 資料型別：每 4 位元為一位十進位數字。 */
export const isBcd = (format: RegisterFormat) => format.startsWith('bcd');

/** 小數位的允許範圍，超出時 10 的次方已無實際意義。 */
export const isDecimals = (value: number) =>
  Number.isInteger(value) && value >= -15 && value <= 15;

/** 工程值 = 原始值 × 10^(−小數位) × 倍率；小數位須為 −15–15 的整數。 */
export function engineeringValue(
  raw: number,
  decimals: number,
  multiplier: number,
): number | undefined {
  if (!Number.isFinite(raw) || !Number.isFinite(multiplier)) return undefined;
  if (!isDecimals(decimals)) return undefined;
  return raw * Math.pow(10, -decimals) * multiplier;
}

/** 暫存器讀值換成數值的方式：資料型別、字組與位元組順序、小數位與倍率。 */
export type NumberConversion = {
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
};

export const defaultConversion: NumberConversion = {
  format: 'uint16',
  lowWordFirst: false,
  swapBytes: false,
  decimals: 0,
  multiplier: 1,
};
