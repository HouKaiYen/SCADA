import { queryOptions } from '@tanstack/react-query';
import { applyMonitoredPages } from './equipment-snapshot';
import type { PageSample } from '@/shared/realtime';
import {
  applyArming,
  applyReadingChanges,
  applyReadings,
  loadEquipmentData,
} from './equipment-store';
import { loadPageScreen, toReadingChanges } from './screen-source';

/**
 * 子系統各頁面的監控快照（設備、點位與讀值）。
 * 讀值之後由即時推送更新（`applyScreenChanges`），收到 ScreenSnapshotRequired 或切換頁面時重新讀取。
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
        applyMonitoredPages(
          subsystemId,
          pageIds,
          screens.map((screen, index) => ({
            ...screen,
            pageId: pageIds[index],
          })),
        );
      applyReadings(
        Object.assign({}, ...screens.map((item) => item.readings)),
        screens.flatMap((item) => item.offline),
        Object.assign({}, ...screens.map((item) => item.versions)),
        screens.flatMap((item) => item.disabled),
      );
      applyArming(Object.assign({}, ...screens.map((item) => item.arming)));
      // 每次讀取都回傳新值，讓使用的畫面重新繪製
      return Date.now();
    },
    refetchOnWindowFocus: false,
    // 快取只供同步讀取，每次進入頁面都以伺服器目前的內容為準
    gcTime: 0,
  });

/** 套用畫面訂閱推送的讀值；有任何變更時回傳 true，呼叫端據此重新繪製。 */
export const applyScreenChanges = (samples: readonly PageSample[]) =>
  applyReadingChanges(toReadingChanges(samples, loadEquipmentData().points));
