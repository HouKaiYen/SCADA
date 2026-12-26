import { queryOptions } from '@tanstack/react-query';
import {
  collectRecords,
  exportRange,
  type ExportContext,
} from '@/features/record-export';
import { api, send } from '@/shared/api';
import type { Period } from '@/shared/lib';
import {
  historyQuery,
  olderThan,
  type DayRange,
  type RecordedPoint,
  type ValueSample,
} from '../model/value-records';
import { trendData, type TrendView } from '../model/value-trend';

/** 可查看且有保存歷史的數值點位。 */
export const recordedPointsQuery = queryOptions({
  queryKey: ['recorded-points'],
  queryFn: async () =>
    (await send(api.GET('/api/recorded-points'))) as readonly RecordedPoint[],
});

/** 目前期間每分鐘更新一次，曲線顯示到現在為止。 */
const trendRefresh = 60_000;

/** 一天、一個月或一年的曲線；date 為期間內任一天。 */
export const trendQuery = (pointId: string, period: Period, date: string) =>
  queryOptions({
    queryKey: ['point-trend', pointId, period, date],
    queryFn: async () =>
      trendData(
        (await send(
          api.GET('/api/points/{pointId}/trend', {
            params: { path: { pointId }, query: { period, date } },
          }),
        )) as TrendView,
      ),
    refetchInterval: ({ state }) =>
      state.data && state.data.until > Date.now() ? trendRefresh : false,
  });

/** 點位保存的數值，新的在前。 */
export async function loadValues(
  pointId: string,
  range: DayRange,
  before?: string,
  { limit, signal }: { limit?: number; signal?: AbortSignal } = {},
) {
  const samples = (await send(
    api.GET('/api/points/{pointId}/history', {
      params: { path: { pointId }, query: historyQuery(range, before, limit) },
      signal,
    }),
  )) as readonly ValueSample[];
  return [...samples].reverse();
}

/** 匯出每批讀取的筆數（伺服器上限）。 */
const exportBatch = 1000;

/** 匯出用：讀到起日為止，只含按下匯出前的紀錄。 */
export async function loadAllValues(
  pointId: string,
  range: DayRange,
  { at, signal, onProgress }: ExportContext,
) {
  const { from, before: end } = historyQuery(range);
  const limit = exportRange(at, from, end);
  if (limit.empty) return [];
  return collectRecords<ValueSample, string>({
    load: async (before = limit.to) => {
      const items = await loadValues(pointId, range, before, {
        limit: exportBatch,
        signal,
      });
      return { items, next: olderThan(items, range, exportBatch) };
    },
    key: ({ sampledAt }) => sampledAt,
    signal,
    onProgress,
  });
}
