import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { refreshAlarms } from '../api/alarm-queries';

/** 一輪常同時有多則警報，等這段時間再一起重讀清單 */
const mergeMs = 300;

/**
 * 要求重新讀取警報清單，mergeMs 內的要求合併成一次。
 * 從第一個要求起算，警報持續不斷時也會定期更新；離開畫面時立即補上尚未執行的一次。
 */
export function useAlarmRefresh() {
  const client = useQueryClient();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      if (timer.current === undefined) return;
      clearTimeout(timer.current);
      timer.current = undefined;
      void refreshAlarms(client);
    },
    [client],
  );
  return useCallback(() => {
    timer.current ??= setTimeout(() => {
      timer.current = undefined;
      void refreshAlarms(client);
    }, mergeMs);
  }, [client]);
}
