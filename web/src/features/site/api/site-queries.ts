import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import {
  loadSiteSettings,
  saveSiteSettings,
  type SiteSettings,
} from './site-source';
import { clearLegacySiteData } from './legacy-cleanup';
import { applySiteSettings } from './site-store';

/** 案場配置；只在明確重新讀取時更新，避免畫面操作到一半內容被換掉。 */
export const siteQuery = queryOptions({
  queryKey: ['site', 'configuration'],
  queryFn: async () => {
    const settings = await loadSiteSettings();
    applySiteSettings(settings);
    // 以伺服器為準，不再讀取先前預覽存在瀏覽器的案場資料
    clearLegacySiteData();
    return settings;
  },
  refetchOnWindowFocus: false,
});

/** 儲存案場配置，成功後以伺服器回傳的內容為準。 */
export function useSaveSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      draft,
      removeLayouts,
    }: {
      draft: SiteSettings;
      removeLayouts?: boolean;
    }) => saveSiteSettings(draft, undefined, removeLayouts),
    onSuccess: (saved) => {
      applySiteSettings(saved);
      queryClient.setQueryData(siteQuery.queryKey, saved);
    },
  });
}
