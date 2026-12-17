import { QueryClient } from '@tanstack/react-query';
import { retryOnNetworkError } from './errors';

/** 伺服器資料快取：讀取只在連線錯誤時重試，400、403、409 等不重試；儲存一律不自動重試。 */
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: retryOnNetworkError },
      mutations: { retry: false },
    },
  });
}
