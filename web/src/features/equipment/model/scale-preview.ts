import {
  decodeBcd,
  decodeNumber,
  isBcd,
  parseRawValue,
} from '@/features/communication';
import { type NumberDecoding } from './point-draft';

/**
 * 數值解碼的試算：輸入原始值文字與位址來源的假設值，回傳工程值、算不出來的原因與公式。
 * reason 只在 result 為 undefined 時有意義。
 */
export function previewScale(
  raw: string,
  decode: NumberDecoding,
  sources: { readonly decimals: number; readonly multiplier: number },
) {
  const rawValue = parseRawValue(raw);
  const result =
    rawValue === undefined
      ? undefined
      : decodeNumber(rawValue, decode, sources);
  const reason =
    rawValue === undefined
      ? '原始值須為數字或 0x 開頭的 16 進位'
      : decode.invalidValue !== undefined && rawValue === decode.invalidValue
        ? '等於無效值'
        : isBcd(decode.format) && decodeBcd(rawValue) === undefined
          ? 'BCD 的位數須為 0–9'
          : '小數位須為 −15–15 的整數';
  const formula = [
    isBcd(decode.format) ? 'BCD(原始值)' : '原始值',
    '× 10^(−小數位)',
    decode.multiplierSource && decode.multiplierPower
      ? '× 10^(放大倍率來源)'
      : '× 放大倍率',
  ].join(' ');
  return { result, reason, formula };
}
