import {
  engineeringValue,
  formats,
  isBcd,
  wordsOf,
  type NumberDecode,
  type RegisterFormat,
} from './io';

/** BCD：每 4 位元為一位十進位數字；任一位數大於 9 時不可判定。 */
export function decodeBcd(raw: number): number | undefined {
  if (!Number.isInteger(raw) || raw < 0) return undefined;
  let value = 0;
  let scale = 1;
  let rest = raw;
  while (rest > 0) {
    const digit = rest % 16;
    if (digit > 9) return undefined;
    value += digit * scale;
    scale *= 10;
    rest = Math.floor(rest / 16);
  }
  return value;
}

/** 小數位與倍率來源讀到的值。 */
export type ScaleSources = { decimals?: number; multiplier?: number };

/**
 * 數值點位的工程值：無效值 → BCD → 原始值 × 10^(−小數位) × 倍率。
 * 倍率取自位址時，可直接作為倍率或作為 10 的次方（例如單位代碼 3＝K）。
 */
export function decodeNumber(
  raw: number,
  decode: NumberDecode,
  sources: ScaleSources = {},
): number | undefined {
  if (decode.invalidValue !== undefined && raw === decode.invalidValue)
    return undefined;
  const value = isBcd(decode.format) ? decodeBcd(raw) : raw;
  if (value === undefined) return undefined;
  const decimals = decode.decimalsSource
    ? (sources.decimals ?? Number.NaN)
    : decode.decimals;
  const source = sources.multiplier ?? Number.NaN;
  const multiplier = decode.multiplierSource
    ? decode.multiplierPower
      ? Math.pow(10, source)
      : source
    : decode.multiplier;
  return engineeringValue(value, decimals, multiplier);
}

/** 解析原始值輸入：十進位或 0x 開頭的 16 進位。 */
export function parseRawValue(text: string): number | undefined {
  const value = text.trim();
  if (/^0x[0-9a-f]+$/i.test(value)) return parseInt(value.slice(2), 16);
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return undefined;
}

/** 以 16 進位標示原始值，例如無效值 0xFFFF。 */
export const rawHex = (value: number) =>
  `0x${value.toString(16).toUpperCase()}`;

/** 試算說明的一個步驟。 */
export type DecodeStep = { label: string; detail: string };

/** 以全形負號顯示數字或算式中的負數。 */
export const minus = (text: string) => text.replace(/^-/, '−');
/** 換算結果的顯示文字：不可判定、整數、指數或 7 位有效數字。 */
export function convertedText(value: number | undefined) {
  if (value === undefined) return '不可判定';
  if (Number.isSafeInteger(value)) return minus(String(value));
  if (Number.isInteger(value) || Math.abs(value) >= 1e15)
    return minus(value.toExponential(6));
  return minus(String(Number(value.toPrecision(7))));
}

/** 16 位元暫存器值的 4 位 16 進位文字，例如 0x4148。 */
export const hex4 = (value: number) =>
  `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
const tidy = (value: number) => Number(value.toPrecision(12));

/** IEEE 754 浮點數的符號、指數與尾數說明。 */
function floatStep(
  bits: bigint,
  double: boolean,
): { detail: string; value: number } {
  const view = new DataView(new ArrayBuffer(8));
  if (double) view.setBigUint64(0, bits);
  else view.setUint32(0, Number(bits));
  const value = double ? view.getFloat64(0) : view.getFloat32(0);
  const fractionBits = double ? 52n : 23n;
  const bias = double ? 1023 : 127;
  const exponentMask = double ? 0x7ffn : 0xffn;
  const sign = Number(bits >> (fractionBits + (double ? 11n : 8n)));
  const exponent = Number((bits >> fractionBits) & exponentMask);
  const fraction = Number(bits & ((1n << fractionBits) - 1n));
  if (exponent === 0 || exponent === Number(exponentMask))
    return {
      detail: `指數為 ${exponent}，為 0、極小值或特殊值（無限大、NaN）：${minus(String(value))}`,
      value,
    };
  const mantissa = 1 + fraction / 2 ** Number(fractionBits);
  return {
    detail: `符號 ${sign}（${sign ? '負' : '正'}）、指數 ${exponent} − ${bias} ＝ ${exponent - bias}、尾數 ${tidy(mantissa)} → ${sign ? '−' : ''}${tidy(mantissa)} × 2^${exponent - bias} ＝ ${minus(String(tidy(value)))}`,
    value,
  };
}

/**
 * 逐步說明暫存器讀值如何換成工程值：讀值 → 位元組交換 → 字組組合 → 依型別判讀 → 無效值 → 小數位與倍率。
 * registers 依位址順序；小數位或倍率取自位址時不套用（以讀值說明）。
 */
export function explainRegisters(
  registers: readonly number[],
  decode: NumberDecode,
): { steps: DecodeStep[]; value?: number } {
  const steps: DecodeStep[] = [];
  const count = registers.length;
  steps.push({
    label: '讀到的暫存器',
    detail: registers
      .map((value, index) => `第 ${index + 1} 個 ＝ ${value}（${hex4(value)}）`)
      .join('、'),
  });
  let words = [...registers];
  if (decode.swapBytes) {
    const swapped = words.map((value) => ((value & 0xff) << 8) | (value >> 8));
    steps.push({
      label: '位元組交換',
      detail: words
        .map((value, index) => `${hex4(value)} → ${hex4(swapped[index])}`)
        .join('、'),
    });
    words = swapped;
  }
  if (count > 1 && decode.lowWordFirst) words = [...words].reverse();
  const combined = words.reduce(
    (total, value) => (total << 16n) | BigInt(value),
    0n,
  );
  const bits = BigInt(16 * count);
  const hexCombined = `0x${combined
    .toString(16)
    .toUpperCase()
    .padStart(4 * count, '0')}`;
  const format = decode.format;
  const integer = !format.startsWith('float') && !isBcd(format);
  if (count > 1) {
    const weights = words.map((value, index) => {
      const shift = 16 * (count - 1 - index);
      return shift === 0
        ? `${value}`
        : `${value} × ${shift === 16 ? '65536' : `2^${shift}`}`;
    });
    steps.push({
      label: decode.lowWordFirst
        ? '組合（低字組在前，先反轉順序）'
        : '組合（高字組在前）',
      detail: `${words.map(hex4).join(' ')} → ${
        integer ? `${weights.join(' ＋ ')} ＝ ${combined}` : hexCombined
      }`,
    });
  }
  if (
    decode.invalidValue !== undefined &&
    combined === BigInt(decode.invalidValue)
  ) {
    steps.push({
      label: '無效值',
      detail: `${rawHex(Number(combined))} 等於設定的無效值，不可判定，卡片顯示「—」`,
    });
    return { steps };
  }
  let raw: number | undefined;
  if (format.startsWith('float')) {
    const result = floatStep(combined, format === 'float64');
    steps.push({ label: '依 IEEE 754 浮點數判讀', detail: result.detail });
    raw = result.value;
  } else if (isBcd(format)) {
    const digits = combined
      .toString(16)
      .toUpperCase()
      .padStart(4 * count, '0');
    const bad = [...digits].find((digit) => digit > '9');
    raw = bad ? undefined : Number(digits);
    steps.push({
      label: 'BCD：每 4 位元為一位數字',
      detail: bad
        ? `${hexCombined} → 位數 ${bad} 大於 9，不可判定`
        : `${hexCombined} → ${[...digits].join('｜')} ＝ ${raw}`,
    });
    if (raw === undefined) return { steps };
  } else if (format.startsWith('int')) {
    const half = 1n << (bits - 1n);
    const negative = combined >= half;
    const signed = negative ? combined - (1n << bits) : combined;
    steps.push({
      label: '有號整數',
      detail: negative
        ? `${combined} ≥ ${half}，為負數：${combined} − ${1n << bits} ＝ ${minus(String(signed))}`
        : `${combined} < ${half}，為正數：${combined}`,
    });
    raw = Number(signed);
  } else {
    steps.push({ label: '無號整數', detail: `直接為 ${combined}` });
    raw = Number(combined);
  }
  if (decode.decimalsSource || decode.multiplierSource) {
    steps.push({
      label: '小數位與放大倍率',
      detail: '取自其他位址，請在下方「試算」輸入來源的值',
    });
    return { steps, value: raw };
  }
  if (decode.decimals === 0 && decode.multiplier === 1)
    return { steps, value: raw };
  const value = engineeringValue(raw, decode.decimals, decode.multiplier);
  if (value === undefined) return { steps };
  const exponent =
    decode.decimals > 0 ? `−${decode.decimals}` : `${-decode.decimals}`;
  steps.push({
    label: '套用小數位與放大倍率',
    detail: `${minus(String(raw))} × 10^(${exponent}) × ${minus(String(decode.multiplier))} ＝ ${minus(String(tidy(value)))}`,
  });
  return { steps, value: tidy(value) };
}

/** 各資料型別的範例讀值（依位址順序）。 */
export const sampleRegisters: Record<NumberDecode['format'], number[]> = {
  uint16: [1234],
  int16: [65516],
  uint32: [1, 57920],
  int32: [65535, 65336],
  float32: [0x4148, 0x0000],
  uint64: [0, 0, 1, 57920],
  int64: [65535, 65535, 65535, 65336],
  float64: [0x4029, 0, 0, 0],
  bcd16: [0x1234],
  bcd32: [0x0012, 0x3456],
};

/**
 * 同一組暫存器讀值依每種資料型別換算的結果，套用字組順序與位元組交換，
 * 不套用小數位、倍率與無效值；每種型別取前面所需的暫存器數。
 */
export function convertAllFormats(
  registers: readonly number[],
  { lowWordFirst, swapBytes }: NumberDecode,
): { format: RegisterFormat; value?: number }[] {
  return formats.map((format) => ({
    format,
    value: explainRegisters(registers.slice(0, wordsOf(format)), {
      kind: 'number',
      format,
      lowWordFirst,
      swapBytes,
      decimals: 0,
      multiplier: 1,
    }).value,
  }));
}
