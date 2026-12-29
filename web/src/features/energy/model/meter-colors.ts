import { chartTheme, seriesColor } from '@/shared/charts';
import { sortByOrder } from '@/shared/lib';

type MeterIdentity = { readonly id: string; readonly name: string };

/** 共用同一份排序規則，避免卡片與分析的來源順序不同。 */
export function meterColors(
  virtuals: readonly MeterIdentity[],
  meters: readonly MeterIdentity[],
  order: readonly string[],
) {
  const byName = (a: MeterIdentity, b: MeterIdentity) =>
    a.name.localeCompare(b.name, 'zh-TW') || a.id.localeCompare(b.id);
  const sorted = [
    ...[...virtuals].sort(byName),
    ...sortByOrder([...meters].sort(byName), order, ({ id }) => id),
  ];
  const colors = new Map(
    sorted.map(({ id }, index) => [id, seriesColor(index)]),
  );
  return (id: string) => colors.get(id) ?? chartTheme.neutral;
}
