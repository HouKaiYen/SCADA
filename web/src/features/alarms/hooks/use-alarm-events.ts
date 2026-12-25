import { useEffect, useRef } from 'react';
import { useRealtime } from '@/shared/realtime';
import type { AlarmEvent } from '../model/alarm-event';

/** 接收即時連線的 `AlarmEvent`；不論目前訂閱哪個畫面都會收到。 */
export function useAlarmEvents(handler: (event: AlarmEvent) => void) {
  const connection = useRealtime();
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(
    () =>
      connection?.on('AlarmEvent', (event: AlarmEvent) =>
        latest.current(event),
      ),
    [connection],
  );
}
