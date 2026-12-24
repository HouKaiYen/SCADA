import { queryOptions } from '@tanstack/react-query';
import type { SitePage } from '@/features/site';
import { fetchSubsystemGraphics } from './graphic-layout-store';

/** 子系統各頁面的圖控版面與標記設定；讀取後放入快取，畫面同步讀取。 */
export const subsystemGraphicsQuery = (
  subsystemId: string,
  pages: readonly SitePage[],
) =>
  queryOptions({
    queryKey: ['graphics', subsystemId, ...pages.map(({ id }) => id)],
    queryFn: () => fetchSubsystemGraphics(subsystemId, pages),
    refetchOnWindowFocus: false,
    // 快取只供同步讀取，每次進入頁面都以伺服器目前的內容為準
    gcTime: 0,
  });
