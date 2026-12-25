import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';
import type { TrendSample } from '@/shared/charts';
import type { HistoryRange, MeasureKey } from '../model/meter-history';

type Meter = { readonly id: string; readonly virtual: boolean };
export type MeterHistory = {
  readonly range: HistoryRange;
  readonly series: Series;
};

/** 重新讀取最新資料的週期（毫秒）；分頁在背景時不更新，回到前景立即補一次。 */
const refreshMs = 10_000;

type Series = Readonly<Partial<Record<MeasureKey, readonly TrendSample[]>>>;

/** 讀取一顆表的歷史；時間用預設範圍，或自訂起訖與每筆涵蓋的秒數。 */
export async function loadMeterHistory(
  { id, virtual }: Meter,
  query: { measure: MeasureKey[] } & (
    { range: HistoryRange } | { from: string; to: string; step: number }
  ),
): Promise<Series> {
  const params = { path: { id }, query };
  const body = (await send(
    virtual
      ? api.GET('/api/virtual-meters/{id}/history', { params })
      : api.GET('/api/meters/{id}/history', { params }),
  )) as unknown as {
    series: {
      measure: MeasureKey;
      points: { at: string; value: number | null }[];
    }[];
  };
  return Object.fromEntries(
    body.series.map(({ measure, points }) => [
      measure,
      points.map(({ at, value }) => ({ time: Date.parse(at), value })),
    ]),
  );
}

/** 一顆表的歷史；暫停時不重新讀取。加選數據期間先沿用目前的圖。 */
export const meterHistoryQuery = (
  meter: Meter,
  range: HistoryRange,
  measures: readonly MeasureKey[],
  paused: boolean,
) =>
  queryOptions({
    queryKey: ['meter-history', meter.id, range, ...measures],
    queryFn: async (): Promise<MeterHistory> => ({
      range,
      series: await loadMeterHistory(meter, { range, measure: [...measures] }),
    }),
    refetchInterval: paused ? false : refreshMs,
    refetchOnWindowFocus: paused ? false : 'always',
    placeholderData: keepPreviousData,
  });
