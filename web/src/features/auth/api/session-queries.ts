import { queryOptions } from '@tanstack/react-query';
import { loadSession } from './session-source';

/** 目前身分的查詢設定；登入、登出、工作階段過期時清除或重新讀取。 */
export const sessionQuery = queryOptions({
  queryKey: ['session'],
  queryFn: () => loadSession(),
  staleTime: 60_000,
});
