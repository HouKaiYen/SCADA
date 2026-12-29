import { hashKey, type QueryClient } from '@tanstack/react-query';
import { resetIdentityStores } from '@/shared/api';
import { sessionQuery } from './session-queries';

/** 換了身分（含轉為訪客）就不沿用前一位的資料與控制權限，只保留目前的身分。 */
export function forgetIdentityData(client: QueryClient) {
  resetIdentityStores();
  void client.resetQueries({
    predicate: ({ queryHash }) => queryHash !== hashKey(sessionQuery.queryKey),
  });
}

/** 登出或登入失效：連同身分一併清除。 */
export function forgetSession(client: QueryClient) {
  resetIdentityStores();
  client.clear();
}

/**
 * 請求被要求登入時的處理：有帳號者清除資料並離開；
 * 訪客可能只是碰到不開放的功能，重新確認資格即可，不再符合時畫面自然回到登入頁。
 */
export function handleUnauthorized(client: QueryClient, leave: () => void) {
  if (client.getQueryData(sessionQuery.queryKey)?.visitor) {
    void client.invalidateQueries({
      queryKey: sessionQuery.queryKey,
      exact: true,
    });
    return;
  }
  forgetSession(client);
  leave();
}
