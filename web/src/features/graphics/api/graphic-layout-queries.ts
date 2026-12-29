import { queryOptions } from '@tanstack/react-query';
import { fetchGraphicSettings, fetchPageLayout } from './graphic-layout-store';

/**
 * 讀取後放入快取，畫面同步讀取。每次進入都以伺服器目前的內容為準；
 * 停留期間不自行重讀，避免編輯中的版本被換掉而蓋過他人的修改。
 */
const loadedOnEntry = {
  staleTime: Infinity,
  refetchOnMount: 'always',
  gcTime: 0,
} as const;

/** 一頁平面圖的版面（設備位置與燈具）。 */
export const pageLayoutQuery = (subsystemId: string, pageId: string) =>
  queryOptions({
    queryKey: ['graphics', 'page', subsystemId, pageId],
    queryFn: ({ signal }) => fetchPageLayout(subsystemId, pageId, signal),
    ...loadedOnEntry,
  });

/** 子系統各頁面共用的標記設定。 */
export const graphicSettingsQuery = (subsystemId: string) =>
  queryOptions({
    queryKey: ['graphics', 'settings', subsystemId],
    queryFn: ({ signal }) => fetchGraphicSettings(subsystemId, signal),
    ...loadedOnEntry,
  });
