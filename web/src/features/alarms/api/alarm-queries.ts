import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  type QueryClient,
} from '@tanstack/react-query';
import { hasEarlierPages } from '@/shared/api';
import {
  liveBatchSize,
  loadAlarmCounts,
  loadLatestAlarm,
  loadLiveAlarms,
  type AlarmScope,
} from './alarm-source';

/** 所有警報資料共用的快取鍵前綴；警報事件到達時，畫面上正在使用的一併重新讀取。 */
export const alarmsKey = ['alarms'] as const;
const liveKey = [...alarmsKey, 'live'] as const;
export const pointAlarmsKey = [...alarmsKey, 'points'] as const;

/** 警報事件到達時重新讀取；已往前翻頁的歷史清單暫停更新，不重抓每一頁。 */
export const refreshAlarms = (client: QueryClient) =>
  client.invalidateQueries({
    queryKey: alarmsKey,
    predicate: (query) =>
      query.queryKey[1] === liveKey[1] || !hasEarlierPages(query),
  });

/** 即時警報則數；畫面平時只讀這一份，不讀警報內容。 */
export const alarmCountsQuery = (scope: AlarmScope = {}) =>
  queryOptions({
    queryKey: [...alarmsKey, 'counts', scope],
    queryFn: () => loadAlarmCounts(scope),
  });

/** 分批讀取的即時警報，以上一批最後一則接續。 */
export const liveAlarmsQuery = (scope: AlarmScope = {}) =>
  infiniteQueryOptions({
    queryKey: [...liveKey, scope],
    queryFn: ({ pageParam }) => loadLiveAlarms({ ...scope, after: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) =>
      page.length < liveBatchSize ? undefined : page.at(-1)?.id,
  });

/** 最急迫的幾則即時警報。 */
export const urgentAlarmsQuery = (limit: number) =>
  queryOptions({
    queryKey: [...alarmsKey, 'urgent', limit],
    queryFn: () => loadLiveAlarms({ limit }),
  });

/** 每次查詢的點位數，避免網址超過伺服器上限 */
const pointBatchSize = 100;

/** 指定點位尚未復歸的警報；換頁讀取期間沿用前一份，不會短暫顯示成正常。 */
export const pointAlarmsQuery = (pointIds: readonly string[]) =>
  queryOptions({
    queryKey: [...pointAlarmsKey, pointIds],
    queryFn: async () => {
      const batches = Array.from(
        { length: Math.ceil(pointIds.length / pointBatchSize) },
        (_, index) =>
          pointIds.slice(index * pointBatchSize, (index + 1) * pointBatchSize),
      );
      const found = await Promise.all(
        batches.map((pointId) =>
          loadLiveAlarms({ recovered: false, pointId, limit: 1000 }),
        ),
      );
      // 群組警報可能同時屬於兩批中的點位
      return [
        ...new Map(found.flat().map((alarm) => [alarm.id, alarm])).values(),
      ];
    },
    placeholderData: keepPreviousData,
  });

export const latestAlarmQuery = queryOptions({
  queryKey: [...alarmsKey, 'latest'],
  queryFn: () => loadLatestAlarm(),
});
