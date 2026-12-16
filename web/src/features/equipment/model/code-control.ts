import { onOffCodes, type CodeState, type IoPoint } from './equipment';
import { isBinary } from './simulation';

/** 可控制的代碼對照在卡片上的控制方式：兩個代碼為開關（第一個為關），三個以上為選單。 */
export type CodeControl =
  | { kind: 'switch'; off: CodeState; on: CodeState }
  | { kind: 'select'; options: readonly CodeState[] };

/** 可控制的數位點位設為按鈕：卡片只提供送出開的按鈕。 */
export const isPulse = (point: IoPoint) =>
  point.writable &&
  point.pulse === true &&
  (point.decode.kind === 'bit' || point.decode.kind === 'registerBit');

export function codeControl(point: IoPoint): CodeControl | undefined {
  if (!point.writable || point.decode.kind !== 'codeMap') return undefined;
  const options = point.decode.codes.map(({ code, text }) => ({ code, text }));
  // 開、關依代碼表所選，不依排列順序
  const pair = onOffCodes(point.decode.codes);
  if (pair)
    return {
      kind: 'switch',
      off: { code: pair.off.code, text: pair.off.text },
      on: { code: pair.on.code, text: pair.on.text },
    };
  return options.length > 2 ? { kind: 'select', options } : undefined;
}

/** 可用開、關操作的控制點位。 */
export const canSwitch = (point: IoPoint) =>
  point.writable &&
  ((isBinary(point) && !isPulse(point)) ||
    codeControl(point)?.kind === 'switch');
