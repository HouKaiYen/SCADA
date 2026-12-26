import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { hasEarlierPages } from '@/shared/api';
import { loadAlarms } from './alarm-source';

/** 所有警報清單共用的快取鍵前綴；警報事件到達時一併重新讀取。 */
export const alarmsKey = ['alarms'] as const;

/** 警報事件到達時重新讀取清單；已往前翻頁的歷史清單暫停更新，不重抓每一頁。 */
export const refreshAlarms = (client: QueryClient) =>
  client.invalidateQueries({
    queryKey: alarmsKey,
    predicate: (query) => !hasEarlierPages(query),
  });

export const activeAlarmsQuery = queryOptions({
  queryKey: [...alarmsKey, 'active'],
  queryFn: () => loadAlarms('active'),
});

export const alarmHistoryQuery = queryOptions({
  queryKey: [...alarmsKey, 'all'],
  queryFn: () => loadAlarms('all'),
});
