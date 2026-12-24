import { queryOptions } from '@tanstack/react-query';
import { loadCommunicationStatus } from './communication-status-source';

/** 伺服器每秒取樣一輪；畫面每 5 秒重新讀取一次。 */
export const statusRefreshMs = 5000;

export const communicationStatusQuery = queryOptions({
  queryKey: ['communication', 'status'],
  queryFn: loadCommunicationStatus,
  refetchInterval: statusRefreshMs,
});
