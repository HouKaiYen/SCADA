import {
  keepPreviousData,
  useInfiniteQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { pauseWhenPaged, showLatestPage } from '@/shared/api';
import { alarmsKey } from '../api/alarm-queries';
import { historyPageSize, loadAlarmHistory } from '../api/alarm-source';
import type { AlarmHistoryFilter } from '../model/alarm-history';

/** 依條件查詢的警報歷史，新的在前；定期更新，翻到更早的警報後暫停。 */
export function useAlarmHistory(filter: AlarmHistoryFilter) {
  const client = useQueryClient();
  const queryKey = [...alarmsKey, 'history', filter];
  const list = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => loadAlarmHistory(filter, pageParam),
    initialPageParam: 0,
    getNextPageParam: (page, pages) =>
      page.length < historyPageSize
        ? undefined
        : pages.length * historyPageSize,
    placeholderData: keepPreviousData,
    ...pauseWhenPaged(),
  });
  // 翻頁以筆數計算位置，期間有新警報時下一頁開頭會與前一頁重疊
  const alarms = list.data && [
    ...new Map(list.data.pages.flat().map((item) => [item.id, item])).values(),
  ];
  return {
    list,
    alarms,
    paused: (list.data?.pages.length ?? 0) > 1,
    resume: () => void showLatestPage(client, queryKey),
  };
}
