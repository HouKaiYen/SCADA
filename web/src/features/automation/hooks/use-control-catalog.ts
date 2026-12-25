import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useAlarmGroups } from '@/features/alarms';
import { loadCatalog } from '@/features/control-targets';
import { pageScreensQuery, siteInfo } from '@/features/equipment';
import { buttonsQuery, groupsQuery } from '@/features/virtual-buttons';

/** 控制目標目錄；操作人員沒有完整的設備清單，依各頁畫面快照取得名稱與狀態文字。 */
export function useControlCatalog(viewOnly: boolean) {
  const [site] = useState(siteInfo);
  const screens = useQueries({
    queries: viewOnly
      ? site.enabledSubsystems.flatMap(({ id }) => {
          const pages = site.pagesOf(id).map((page) => page.id);
          return pages.length ? [pageScreensQuery(id, pages, true)] : [];
        })
      : [],
  });
  const buttons = useQuery(buttonsQuery).data;
  const groups = useQuery(groupsQuery).data;
  const alarmGroups = useAlarmGroups().data;
  const version = screens.map(({ data }) => data ?? 0).join();
  return useMemo(() => {
    // 畫面快照、虛擬按鍵、控制群組或警報群組到達後重建
    void [version, buttons, groups, alarmGroups];
    return loadCatalog();
  }, [version, buttons, groups, alarmGroups]);
}
