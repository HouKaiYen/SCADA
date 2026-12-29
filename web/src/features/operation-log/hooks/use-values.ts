import { useInfiniteQuery } from '@tanstack/react-query';
import { loadValues } from '../api/value-source';
import {
  olderThan,
  type DayRange,
  type RecordedPoint,
} from '../model/value-records';

/** 一段日期內保存的數值；可接續載入更早的。 */
export function useValues(
  point: RecordedPoint,
  range: DayRange,
  enabled: boolean,
) {
  return useInfiniteQuery({
    queryKey: ['point-values', point.id, range],
    queryFn: ({ pageParam }) => loadValues(point.id, range, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => olderThan(page, range),
    enabled,
    // 換日期時保留舊內容；換點位時不可把別的點位的數值掛在新點位下
    placeholderData: (previous, query) =>
      query?.queryKey[1] === point.id ? previous : undefined,
  });
}
