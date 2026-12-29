import { isBacnetArea, isBitArea } from '@/features/communication';
import {
  bacnetDecode,
  defaultNumber,
  type Decoding,
} from '@/features/equipment';
import { pointWords, type TemplatePoint } from './device-template';

/** 點位的解碼：型別、字組與位元組順序、小數位以點位表為準，其餘取自帶入的設定。 */
export function templateDecode(point: TemplatePoint): Decoding {
  const base = point.settings?.decode ?? defaultDecode(point);
  if (base.kind === 'analog')
    return { ...base, decimals: point.decimals ?? base.decimals };
  if (base.kind !== 'number') return base;
  return {
    ...base,
    format: point.format ?? 'uint16',
    // 16 位元沒有字組順序
    lowWordFirst: pointWords(point) > 1 && point.lowWordFirst === true,
    swapBytes: point.swapBytes ?? false,
    decimals: point.decimals ?? 0,
  };
}

function defaultDecode({ area }: TemplatePoint): Decoding {
  if (isBacnetArea(area)) return bacnetDecode(area);
  return isBitArea(area) ? { kind: 'bit' } : defaultNumber;
}
