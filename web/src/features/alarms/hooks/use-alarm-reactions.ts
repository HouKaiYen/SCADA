import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRealtime } from '@/shared/realtime';
import { alarmReactionsQuery } from '../api/alarm-reactions';
import { defaultReactions } from '../api/alarm-store';

/** 目前的警報反應；第一次讀到前與一直讀不到時用預設值，寧可多提醒。 */
export function useAlarmReactions() {
  return useQuery(alarmReactionsQuery).data?.reactions ?? defaultReactions;
}

/** 其他人修改後與重新連線後重新讀取；同一畫面只需掛一次。 */
export function useAlarmReactionsSync() {
  const client = useQueryClient();
  const connection = useRealtime();
  useEffect(() => {
    if (!connection) return;
    const reload = () =>
      void client.invalidateQueries({
        queryKey: alarmReactionsQuery.queryKey,
      });
    const cleanups = [
      connection.on('AlarmReactionsChanged', reload),
      connection.onReconnected(reload),
    ];
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [client, connection]);
}
