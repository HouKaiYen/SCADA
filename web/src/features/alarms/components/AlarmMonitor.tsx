import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRealtime } from '@/shared/realtime';
import { alarmsKey } from '../api/alarm-queries';

/** 監控區常駐：警報發生、確認、復歸或斷線恢復時，讓警報清單重新讀取。 */
export function AlarmMonitor() {
  const client = useQueryClient();
  const connection = useRealtime();
  useEffect(() => {
    if (!connection) return;
    const refresh = () =>
      void client.invalidateQueries({ queryKey: alarmsKey });
    const cleanups = [
      connection.on('AlarmEvent', refresh),
      connection.on('AlarmsChanged', refresh),
      connection.onReconnected(refresh),
    ];
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [client, connection]);
  return null;
}
