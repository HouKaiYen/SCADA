import { useQuery } from '@tanstack/react-query';
import { sessionQuery } from '@/features/auth';
import { camerasQuery } from '../api/cameras';

/** 頁面上的攝影機；不登入的訪客不讀取（攝影機不開放訪客）。 */
export function useCameras(pageId: string | undefined) {
  const { data: session } = useQuery(sessionQuery);
  return useQuery({
    ...camerasQuery(pageId ?? ''),
    enabled: !!session && pageId !== undefined,
    // 監控畫面長開，連線狀態與工程人員的修改要跟上
    refetchInterval: 20_000,
  });
}
