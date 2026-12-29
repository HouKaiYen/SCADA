import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { alarmCountsQuery, liveAlarmsQuery } from '../api/alarm-queries';
import { liveBatchSize, type AlarmScope } from '../api/alarm-source';
import { activeCount } from '../model/alarm-counts';

/** 分批讀取的即時警報與全部則數；尚未讀取的按下才接續。 */
export function useLiveAlarms(scope: AlarmScope = {}, enabled = true) {
  const { data: counts } = useQuery({
    ...alarmCountsQuery(scope),
    enabled,
    placeholderData: keepPreviousData,
  });
  const list = useInfiniteQuery({
    ...liveAlarmsQuery(scope),
    enabled,
    placeholderData: keepPreviousData,
  });
  const alarms = list.data?.pages.flat();
  const remaining = counts
    ? Math.max(0, activeCount(counts) - (alarms?.length ?? 0))
    : 0;
  return {
    alarms,
    counts,
    failed: list.isError,
    more: list.hasNextPage && remaining > 0 && (
      <button
        type="button"
        disabled={list.isFetchingNextPage}
        onClick={() => void list.fetchNextPage()}
      >
        再顯示 {Math.min(liveBatchSize, remaining)} 則（還有 {remaining} 則）
      </button>
    ),
  };
}
