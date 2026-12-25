import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRealtime } from '@/shared/realtime';
import { alarmGroupsQuery, savingAlarmGroups } from '../api/alarm-groups';

/** 伺服器上的警報群組；其他人修改後與重新連線後重新讀取。 */
export function useAlarmGroups() {
  const client = useQueryClient();
  const connection = useRealtime();
  useEffect(() => {
    if (!connection) return;
    const reload = () => {
      // 自己的儲存送完後本來就會重新讀取
      if (!savingAlarmGroups())
        void client.invalidateQueries({
          queryKey: alarmGroupsQuery.queryKey,
        });
    };
    const cleanups = [
      connection.on('AlarmGroupsChanged', reload),
      connection.onReconnected(reload),
    ];
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [client, connection]);
  return useQuery(alarmGroupsQuery);
}
