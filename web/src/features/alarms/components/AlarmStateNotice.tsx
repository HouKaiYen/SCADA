import { notifyManager, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';
import { alarmCountsQuery, pointAlarmsKey } from '../api/alarm-queries';
import './alarm-state-notice.css';

/** 畫面上是否有點位警報讀取失敗；由各圖面自行查詢，這裡只看結果。 */
function usePointAlarmsFailed() {
  const cache = useQueryClient().getQueryCache();
  return useSyncExternalStore(
    useCallback(
      (notify) => cache.subscribe(notifyManager.batchCalls(notify)),
      [cache],
    ),
    () =>
      cache
        .findAll({ queryKey: pointAlarmsKey, type: 'active' })
        .some(({ state }) => state.status === 'error'),
  );
}

/** 監控畫面的警報狀態取自伺服器；讀不到時明講，避免把沒有標示誤認為正常。 */
export function AlarmStateNotice() {
  const { isError } = useQuery(alarmCountsQuery());
  const pointsFailed = usePointAlarmsFailed();
  return isError || pointsFailed ? (
    <span className="alarm-state-notice" role="alert">
      無法讀取警報狀態，圖面與卡片的警報標示可能不是最新的。
    </span>
  ) : null;
}
