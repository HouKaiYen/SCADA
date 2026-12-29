import type { CodeState, Decoding } from './equipment';

/** 以新的狀態清單取代多狀態解碼的狀態（多位元組合為 states，其餘為 codes）。 */
export function withStates(
  decode: Decoding,
  states: readonly CodeState[],
): Decoding {
  if (decode.kind === 'bitCombo') return { ...decode, states };
  if (decode.kind === 'codeMap' || decode.kind === 'bitField')
    return { ...decode, codes: states };
  return decode;
}
