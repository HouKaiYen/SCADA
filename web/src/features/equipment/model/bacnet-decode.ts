import { isBitArea, type BacnetArea } from '@/features/communication';
import type { Decoding } from './equipment';

/** 依物件類型決定解碼方式；BACnet 的值已帶型別，不需設定資料型別。 */
export function bacnetDecode(area: BacnetArea): Decoding {
  if (isBitArea(area)) return { kind: 'bit' };
  return area.startsWith('analog')
    ? { kind: 'analog', decimals: 1 }
    : { kind: 'codeMap', codes: [{ code: '1', text: '' }] };
}
