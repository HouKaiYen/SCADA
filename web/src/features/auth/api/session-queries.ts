import { queryOptions, useQuery } from '@tanstack/react-query';
import { loadGrants, loadSession } from './session-source';

/** 目前身分的查詢設定；登入、登出、工作階段過期時清除或重新讀取。 */
export const sessionQuery = queryOptions({
  queryKey: ['session'],
  queryFn: () => loadSession(),
  staleTime: 60_000,
});

/**
 * 畫面持續使用的身分查詢。即時連線中斷時伺服器可能已重新啟動而使工作階段失效（連線重試會一直收到 401），
 * 上次讀取失敗時伺服器可能尚未恢復，兩者都每 10 秒重新查詢，恢復後不需任何操作。
 */
export function useLiveSession(realtimeDown: boolean) {
  return useQuery({
    ...sessionQuery,
    refetchInterval: (query) =>
      realtimeDown || query.state.status === 'error' ? 10_000 : false,
  });
}

export const grantsQuery = queryOptions({
  queryKey: ['session', 'grants'],
  queryFn: () => loadGrants(),
  staleTime: 60_000,
});
