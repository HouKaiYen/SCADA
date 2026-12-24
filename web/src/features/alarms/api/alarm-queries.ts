import { queryOptions } from '@tanstack/react-query';
import { loadAlarms } from './alarm-source';

/** 所有警報清單共用的快取鍵前綴；警報事件到達時一併重新讀取。 */
export const alarmsKey = ['alarms'] as const;

export const activeAlarmsQuery = queryOptions({
  queryKey: [...alarmsKey, 'active'],
  queryFn: () => loadAlarms('active'),
});

export const alarmHistoryQuery = queryOptions({
  queryKey: [...alarmsKey, 'all'],
  queryFn: () => loadAlarms('all'),
});
