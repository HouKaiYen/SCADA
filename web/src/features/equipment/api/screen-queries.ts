import { queryOptions } from '@tanstack/react-query';
import { applyMonitoredPages } from './equipment-snapshot';
import { applyReadings } from './equipment-store';
import { loadPageScreen } from './screen-source';

/**
 * 子系統各頁面的監控快照（設備、點位與讀值）。
 * `applyEquipment` 為 true 時（操作員）以快照的設備取代快取；工程人員已有完整的設備清單，只更新讀值。
 */
export const pageScreensQuery = (
  subsystemId: string,
  pageIds: readonly string[],
  applyEquipment: boolean,
) =>
  queryOptions({
    queryKey: ['screens', subsystemId, ...pageIds, applyEquipment],
    queryFn: async () => {
      const screens = await Promise.all(
        pageIds.map((id) => loadPageScreen(subsystemId, id)),
      );
      if (applyEquipment)
        applyMonitoredPages(subsystemId, pageIds, {
          equipment: screens.flatMap(({ equipment }) => equipment),
          points: screens.flatMap(({ points }) => points),
        });
      applyReadings(
        Object.assign({}, ...screens.map((item) => item.readings)),
        screens.flatMap((item) => item.offline),
      );
      return true;
    },
    refetchOnWindowFocus: false,
    refetchInterval: 5000,
    // 快取只供同步讀取，每次進入頁面都以伺服器目前的內容為準
    gcTime: 0,
  });
