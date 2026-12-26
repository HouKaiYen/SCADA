import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useScreenSubscription } from '@/shared/realtime';
import { overviewQuery, type Overview } from '../api/overview-queries';

/**
 * 監控總覽彙總：進入時讀快照，之後由 `OverviewChanged` 更新；
 * 斷線恢復時重新讀取快照。以子系統代碼查詢。
 */
export function useOverview() {
  const client = useQueryClient();
  const { data, isError } = useQuery(overviewQuery);
  useScreenSubscription('overview', {
    onChanges: () => undefined,
    onSnapshotRequired: () =>
      void client.invalidateQueries({ queryKey: overviewQuery.queryKey }),
    onOverview: (summary) =>
      client.setQueryData(overviewQuery.queryKey, summary as Overview),
  });
  return {
    failed: isError,
    loading: !data && !isError,
    loadShedding: data?.loadShedding ?? null,
    summaryOf: (id: string) => data?.subsystems.find((item) => item.id === id),
  };
}
