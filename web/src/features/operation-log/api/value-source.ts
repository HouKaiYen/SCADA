import { queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';
import {
  historyQuery,
  type DayRange,
  type RecordedPoint,
  type ValueSample,
} from '../model/value-records';

/** 可查看且有保存歷史的數值點位。 */
export const recordedPointsQuery = queryOptions({
  queryKey: ['recorded-points'],
  queryFn: async () =>
    (await send(api.GET('/api/recorded-points'))) as readonly RecordedPoint[],
});

/** 點位保存的數值，新的在前。 */
export async function loadValues(
  pointId: string,
  range: DayRange,
  before?: string,
) {
  const samples = (await send(
    api.GET('/api/points/{pointId}/history', {
      params: { path: { pointId }, query: historyQuery(range, before) },
    }),
  )) as readonly ValueSample[];
  return [...samples].reverse();
}
