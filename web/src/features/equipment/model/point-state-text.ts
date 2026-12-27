import { codeLabel } from './code-radix';
import { bitLabel, multiStates, radixOf } from './point-decoding';
import { type Point } from './equipment';

/** 點位列名稱下方的狀態文字或單位。 */
export function stateText(point: Point) {
  const bits = bitLabel(point.decode);
  if (point.decode.kind === 'codeMap' || point.decode.kind === 'bitField') {
    const codes = point.decode.codes
      .map((row) => `${codeLabel(row.code, radixOf(point.decode))}=${row.text}`)
      .join('、');
    return [point.decode.kind === 'bitField' ? bits : '', codes || point.unit]
      .filter(Boolean)
      .join('｜');
  }
  const states = multiStates(point);
  if (states) return states.map((row) => row.text).join('／');
  if (point.decode.kind === 'number' || point.decode.kind === 'analog')
    return point.unit;
  return `${point.offText}／${point.onText}`;
}
