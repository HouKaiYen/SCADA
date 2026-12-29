import {
  queryOptions,
  skipToken,
  type QueryClient,
} from '@tanstack/react-query';
import { equipmentQuery } from './equipment-queries';
import {
  applyMonitoredPages,
  currentEquipmentState,
} from './equipment-snapshot';
import type { PageSample } from '@/shared/realtime';
import {
  applyArming,
  applyReleasable,
  applyReadingChanges,
  applyReadings,
  loadEquipmentData,
} from './equipment-store';
import type { Equipment, MeterKind } from '../model/equipment';
import { energySubsystem, meterKindOf } from '../model/meter';
import { loadMeters, withMeters } from './meter-settings';
import {
  loadPageScreen,
  loadScreen,
  toReadingChanges,
  type ScreenSnapshot,
} from './screen-source';

/**
 * 一頁的監控快照。只讀取、不套用，預抓其他頁時不影響目前頁；顯示該頁前由 `usePageSnapshots` 套用。
 * 何時重讀由圖控決定（換到該頁、收到 ScreenSnapshotRequired），因此不會自行過期。
 */
export const pageSnapshotQuery = (subsystemId: string, pageId: string) =>
  queryOptions({
    queryKey: ['screens', 'page', subsystemId, pageId],
    queryFn: ({ signal }) => loadPageScreen(subsystemId, pageId, signal),
    staleTime: Infinity,
    refetchOnMount: 'always',
    // 離開圖控或換到更遠的頁面就丟棄，下次以伺服器目前的內容為準
    gcTime: 0,
    // 內容相同也視為新的快照，確保重讀後一定套用
    structuralSharing: false,
  });

/** 把快照的讀值與開關狀態放進共用的讀值表；`applyEquipment` 為 true 時也以快照的設備取代快取。 */
function applyScreens(
  client: QueryClient,
  subsystemId: string,
  pageIds: readonly string[],
  screens: readonly ScreenSnapshot[],
  applyEquipment: boolean,
) {
  // 讀取途中完整資料可能已先載入，此時不再以快照取代，避免誤判為已修改
  const partial = client.getQueryData(equipmentQuery.queryKey) === undefined;
  if (applyEquipment && partial)
    applyMonitoredPages(
      subsystemId,
      pageIds,
      screens.map((screen, index) => ({ ...screen, pageId: pageIds[index] })),
    );
  applyReadings(
    Object.assign({}, ...screens.map((item) => item.readings)),
    screens.flatMap((item) => item.offline),
    Object.assign({}, ...screens.map((item) => item.versions)),
    screens.flatMap((item) => item.disabled),
  );
  applyArming(Object.assign({}, ...screens.map((item) => item.arming)));
  applyReleasable(screens.flatMap((item) => item.releasablePointIds));
  // 每次讀取都回傳新值，讓使用的畫面重新繪製
  return Date.now();
}

/**
 * 子系統各頁面的監控快照（設備、點位與讀值）。
 * 讀值之後由即時推送更新（`applyScreenChanges`），收到 ScreenSnapshotRequired 或切換頁面時重新讀取。
 * `applyEquipment` 為 true 時（沒有完整設備清單）以快照的設備取代快取；已有完整清單時只更新讀值。
 */
export const pageScreensQuery = (
  subsystemId: string,
  pageIds: readonly string[],
  applyEquipment: boolean,
) =>
  queryOptions({
    queryKey: ['screens', subsystemId, ...pageIds, applyEquipment],
    queryFn: async ({ client, signal }) => {
      const screens = await Promise.all(
        pageIds.map((id) => loadPageScreen(subsystemId, id, signal)),
      );
      return applyScreens(
        client,
        subsystemId,
        pageIds,
        screens,
        applyEquipment,
      );
    },
    refetchOnWindowFocus: false,
    // 快取只供同步讀取，每次進入頁面都以伺服器目前的內容為準
    gcTime: 0,
  });

/** 整個子系統（不分頁面）的即時畫面識別。 */
export const subsystemScreen = (subsystemId: string) =>
  `subsystem:${subsystemId}`;

/** 整個子系統的監控快照，供不分頁面列出全部設備的電梯頁使用。 */
export const subsystemScreenQuery = (
  subsystemId: string,
  applyEquipment: boolean,
) =>
  queryOptions({
    queryKey: ['screens', 'subsystem', subsystemId, applyEquipment],
    queryFn: async ({ client, signal }) => {
      const screen = await loadScreen(subsystemScreen(subsystemId), signal);
      // 快取中原有的頁面也要取代，設備已全部移走的頁面才不會留下舊設備
      const pageIds = [
        ...new Set(
          [...loadEquipmentData().equipment, ...screen.equipment]
            .filter((item) => item.subsystemId === subsystemId)
            .map(({ pageId }) => pageId),
        ),
      ];
      return applyScreens(
        client,
        subsystemId,
        pageIds,
        pageIds.map(() => screen),
        applyEquipment,
      );
    },
    refetchOnWindowFocus: false,
    gcTime: 0,
  });

/** 電表頁或水表頁的即時畫面識別。 */
export const meterScreen = (kind: MeterKind) => `energy:${kind}`;

/** 電表頁或水表頁的監控快照；操作員沒有工程資料，表的設定另外讀取。能源的表沒有所在頁面（識別碼為空）。 */
export const meterScreenQuery = (kind: MeterKind, applyEquipment: boolean) =>
  queryOptions({
    queryKey: ['screens', energySubsystem, kind, applyEquipment],
    queryFn: async ({ client }) => {
      const [screen, meters] = await Promise.all([
        loadScreen(meterScreen(kind)),
        applyEquipment ? loadMeters() : [],
      ]);
      return applyScreens(
        client,
        energySubsystem,
        [''],
        [withMeters(screen, meters)],
        applyEquipment,
      );
    },
    refetchOnWindowFocus: false,
    gcTime: 0,
  });

/** 設備讀值所在的即時畫面：電表與水表為能源頁，其他為所在頁面；未指定頁面時沒有。 */
export const equipmentScreen = (equipment: Equipment) =>
  equipment.subsystemId === energySubsystem
    ? meterScreen(meterKindOf(equipment))
    : equipment.pageId
      ? `page:${equipment.subsystemId}:${equipment.pageId}`
      : null;

/** 工程區預覽單一設備用的讀值；設備清單沿用編輯中的內容，只更新讀值。 */
export const equipmentScreenQuery = (screen: string | null) =>
  queryOptions({
    queryKey: ['screens', 'equipment', screen],
    queryFn: screen
      ? async ({ client }) =>
          applyScreens(client, '', [], [await loadScreen(screen)], false)
      : skipToken,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });

/** 套用畫面訂閱推送的讀值；有任何變更時回傳 true，呼叫端據此重新繪製。 */
export const applyScreenChanges = (samples: readonly PageSample[]) =>
  applyReadingChanges(
    toReadingChanges(samples, currentEquipmentState().points),
  );
