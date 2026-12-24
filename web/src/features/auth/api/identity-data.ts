import { hashKey, type QueryClient } from '@tanstack/react-query';
import { sessionQuery } from './session-queries';

/** 換了身分（含轉為訪客）就不沿用前一位的資料與控制權限，只保留目前的身分。 */
export function forgetIdentityData(client: QueryClient) {
  void client.resetQueries({
    predicate: ({ queryHash }) => queryHash !== hashKey(sessionQuery.queryKey),
  });
}
