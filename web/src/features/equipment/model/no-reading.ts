import type { Point } from './equipment';

/** 點位沒有真實讀值的原因。 */
export type NoReadingReason =
  '通訊已停用' | '通訊位址未建立' | '模組離線' | '尚未讀到';

type ReadingContext = {
  /** 點位已綁定存在的通訊位址 */
  hasAddress: boolean;
  /** 點位所屬模組在線且讀值品質正常 */
  online: boolean;
  /** 點位所屬通訊連線或模組已停用 */
  disabled?: boolean;
  /** 即時讀值（以點位識別碼為鍵；數值點位也可取起始位址） */
  live: Readonly<Record<string, number | string>>;
};

/** 點位沒有真實讀值時回傳原因；有讀值回傳 undefined。 */
export function noReadingReason(
  point: Point,
  { hasAddress, online, live, disabled = false }: ReadingContext,
): NoReadingReason | undefined {
  const reading =
    live[point.id] ??
    (point.decode.kind === 'number' ? live[point.addressId] : undefined);
  if (disabled) return '通訊已停用';
  if (reading !== undefined && online) return undefined;
  if (!hasAddress) return '通訊位址未建立';
  if (!online) return '模組離線';
  return reading === undefined ? '尚未讀到' : undefined;
}

export const noReadingText = (reason: NoReadingReason) => `無讀值（${reason}）`;
