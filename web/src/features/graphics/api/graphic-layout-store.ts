import { refreshEquipment } from '@/features/equipment';
import { defaultMarkerBaseSize } from '@/shared/floor-plan';
import type { SitePage } from '@/features/site';
import type {
  EquipmentDisplay,
  MarkerPositions,
} from '../model/subsystems/graphic-view';
import {
  emptyLayout,
  loadGraphicSettings,
  loadPageLayout,
  saveGraphicSettings,
  savePageLayout,
  type GraphicSettings,
  type PageLayout,
} from './graphic-layout-source';

/** 位置依子系統與頁面保存，標記大小由子系統共用，名稱與卡片依設備設定。 */
export type GraphicLayout = {
  readonly positions: MarkerPositions;
  readonly markerBaseSize: number;
  /** 舊版子系統的標記文字預設值 */
  readonly showLabels: boolean;
  readonly equipmentDisplay: readonly EquipmentDisplay[];
};

/**
 * 已從伺服器載入的圖控版面與子系統設定。畫面載入完成後同步讀取這裡，
 * 儲存時以這裡的版本與伺服器比對；尚未載入的頁面使用預設值。
 */
const pages = new Map<string, PageLayout>();
const settings = new Map<string, GraphicSettings>();
const defaults: GraphicSettings = {
  revision: 0,
  markerBaseSize: defaultMarkerBaseSize,
  showLabels: false,
  equipmentDisplay: [],
};
const pageKey = (subsystemId: string, pageId: string) =>
  `${subsystemId}:${pageId}`;

/** 讀取一頁平面圖的版面並放入快取；點位總表的內容另外讀取。 */
export async function fetchPageLayout(
  subsystemId: string,
  pageId: string,
  signal?: AbortSignal,
) {
  pages.set(
    pageKey(subsystemId, pageId),
    await loadPageLayout(subsystemId, pageId, signal),
  );
  return true;
}

/** 讀取子系統各頁面共用的標記設定並放入快取。 */
export async function fetchGraphicSettings(
  subsystemId: string,
  signal?: AbortSignal,
) {
  settings.set(subsystemId, await loadGraphicSettings(subsystemId, signal));
  return true;
}

export const currentPageLayout = (subsystemId: string, pageId: string) =>
  pages.get(pageKey(subsystemId, pageId)) ?? emptyLayout;

export const currentSettings = (subsystemId: string) =>
  settings.get(subsystemId) ?? defaults;

export function loadMarkerSize(subsystemId: string): number {
  return currentSettings(subsystemId).markerBaseSize;
}

export function loadGraphicLayout(
  subsystemId: string,
  floor: SitePage,
): GraphicLayout {
  const { markerBaseSize, showLabels, equipmentDisplay } =
    currentSettings(subsystemId);
  return {
    positions: currentPageLayout(subsystemId, floor.id).positions,
    markerBaseSize,
    showLabels,
    equipmentDisplay,
  };
}

/** 變更標記設定；與目前相同時不送出。被他人更新時丟出 ConflictError。 */
async function saveSettings(
  subsystemId: string,
  next: Omit<GraphicSettings, 'revision'>,
) {
  const current = currentSettings(subsystemId);
  const previous = new Map(
    current.equipmentDisplay.map((item) => [item.equipmentId, item]),
  );
  const equipmentDisplay = next.equipmentDisplay.filter((item) => {
    const before = previous.get(item.equipmentId);
    return (
      before?.showMarkerName !== item.showMarkerName ||
      before.showBesidePlan !== item.showBesidePlan
    );
  });
  if (
    !equipmentDisplay.length &&
    current.markerBaseSize === next.markerBaseSize &&
    current.showLabels === next.showLabels
  )
    return;
  settings.set(
    subsystemId,
    await saveGraphicSettings(subsystemId, {
      ...current,
      ...next,
      equipmentDisplay,
    }),
  );
  // 圖控會一併更新設備版本和常駐卡片，重讀比對基準並保留未送出的草稿。
  if (equipmentDisplay.length) await refreshEquipment();
}

export const saveMarkerSize = (subsystemId: string, markerBaseSize: number) =>
  saveSettings(subsystemId, {
    ...currentSettings(subsystemId),
    markerBaseSize,
  });

export const saveEquipmentDisplay = (
  subsystemId: string,
  equipmentDisplay: readonly EquipmentDisplay[],
) =>
  saveSettings(subsystemId, {
    ...currentSettings(subsystemId),
    equipmentDisplay,
  });

/** 儲存一頁的版面：位置連同該頁既有的燈具一起送出，另含子系統的標記設定。 */
export async function saveGraphicLayout(
  subsystemId: string,
  floor: SitePage,
  { positions, ...nextSettings }: GraphicLayout,
) {
  await saveSettings(subsystemId, nextSettings);
  if (positions === currentPageLayout(subsystemId, floor.id).positions) return;
  pages.set(
    pageKey(subsystemId, floor.id),
    await savePageLayout(subsystemId, floor.id, {
      ...currentPageLayout(subsystemId, floor.id),
      positions,
    }),
  );
}

/** 儲存一頁的燈具：連同既有的設備位置一起送出。 */
export async function savePageLights(
  subsystemId: string,
  pageId: string,
  lights: readonly unknown[],
) {
  pages.set(
    pageKey(subsystemId, pageId),
    await savePageLayout(subsystemId, pageId, {
      ...currentPageLayout(subsystemId, pageId),
      lights,
    }),
  );
}
