import type { Range } from './axis';
import type { TrendSeries } from './trend-types';

/** 提示框是 HTML 字串，數據名稱與事件說明可能來自使用者輸入，一律跳脫。 */
export const escapeHtml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export const formatNumber = (
  value: number | null | undefined,
  digits: number,
) =>
  value?.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }) ?? '無資料';

export type Panel = {
  readonly unit: string;
  readonly series: readonly TrendSeries[];
};

/** 單位相同的數據放同一個圖層。 */
export function panelsOf(series: readonly TrendSeries[]): Panel[] {
  const panels: { unit: string; series: TrendSeries[] }[] = [];
  for (const item of series) {
    const found = panels.find(({ unit }) => unit === item.unit);
    if (found) found.series.push(item);
    else panels.push({ unit: item.unit, series: [item] });
  }
  return panels;
}

/** 顯示中數據的最新有效時間；全為空值時以最後一個區間為準。 */
export function latestTimeOf(
  series: readonly TrendSeries[],
): number | undefined {
  let latest: number | undefined;
  for (const { points } of series) {
    for (let index = points.length - 1; index >= 0; index -= 1) {
      const { time, value } = points[index];
      if (value === null) continue;
      latest = Math.max(latest ?? time, time);
      break;
    }
  }
  return latest ?? series[0]?.points.at(-1)?.time;
}

/** 資料範圍：時間軸全範圍（左右各留半個間隔，長條才不會被切掉）、各圖層的資料。 */
export function extentOf(series: readonly TrendSeries[], timeStep?: number) {
  const points = series[0]?.points ?? [];
  const first = points[0]?.time ?? 0;
  const last = points.at(-1)?.time ?? 0;
  const step = timeStep ?? (points.length > 1 ? points[1].time - first : 1);
  return {
    step,
    full: { min: first - step / 2, max: last + step / 2 } as Range,
  };
}
