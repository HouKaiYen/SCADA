import type { IconKind, IconState } from '@/shared/floor-plan';
import { multiStates } from './point-decoding';
import { type Point } from './equipment';

/** 代碼對照點位目前代碼所指定的圖示。 */
export function codeLook(
  point: Point,
  value: number | string,
): { kind: IconKind; state?: IconState } | undefined {
  const item = multiStates(point)?.find(({ code }) => code === String(value));
  return item?.icon ? { kind: item.icon, state: item.iconState } : undefined;
}

export const codeIcon = (point: Point, value: number | string) =>
  codeLook(point, value)?.kind;
