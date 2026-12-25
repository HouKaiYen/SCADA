import { useSyncExternalStore } from 'react';
import type { RealtimeConnection } from './connection';
import './realtime-status.css';

/** 連線狀態。 */
export function useRealtimeStatus(connection: RealtimeConnection) {
  return useSyncExternalStore(
    (listener) => connection.subscribe(listener),
    () => connection.status,
  );
}

/** 導覽列提示：即時連線中斷時顯示，讀值可能過時；恢復後自動消失。 */
export function RealtimeStatusNotice({
  connection,
}: {
  connection: RealtimeConnection;
}) {
  const status = useRealtimeStatus(connection);
  if (status !== 'reconnecting' && status !== 'disconnected') return null;
  return (
    <span className="realtime-status" role="status">
      連線中斷，重新連線中
    </span>
  );
}
