import { defaultMarkerBaseSize } from '@/shared/floor-plan';
import { isBoardPage, type SitePage } from '@/features/site';
import type { MarkerPositions } from '../model/subsystems/graphic-view';
import {
  emptyLayout,
  loadGraphicSettings,
  loadPageLayout,
  saveGraphicSettings,
  savePageLayout,
  type GraphicSettings,
  type PageLayout,
} from './graphic-layout-source';

/** 位置依子系統與頁面保存，標記大小與文字顯示由子系統各頁面共用。 */
export type GraphicLayout = {
  readonly positions: MarkerPositions;
  readonly markerBaseSize: number;
  /** 標記下方顯示設備名稱 */
  readonly showLabels: boolean;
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
};
const pageKey = (subsystemId: string, pageId: string) =>
  `${subsystemId}:${pageId}`;

/** 讀取子系統的設定與各平面圖頁的版面並放入快取；點位總表的內容另外讀取。 */
export async function fetchSubsystemGraphics(
  subsystemId: string,
  sitePages: readonly SitePage[],
) {
  const pageIds = sitePages
    .filter((page) => !isBoardPage(page))
    .map(({ id }) => id);
  const [loaded, ...layouts] = await Promise.all([
    loadGraphicSettings(subsystemId),
    ...pageIds.map((id) => loadPageLayout(subsystemId, id)),
  ]);
  settings.set(subsystemId, loaded);
  pageIds.forEach((id, index) =>
    pages.set(pageKey(subsystemId, id), layouts[index]),
  );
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
  const { markerBaseSize, showLabels } = currentSettings(subsystemId);
  return {
    positions: currentPageLayout(subsystemId, floor.id).positions,
    markerBaseSize,
    showLabels,
  };
}

/** 變更標記設定；與目前相同時不送出。被他人更新時丟出 ConflictError。 */
async function saveSettings(
  subsystemId: string,
  next: Pick<GraphicSettings, 'markerBaseSize' | 'showLabels'>,
) {
  const current = currentSettings(subsystemId);
  if (
    current.markerBaseSize === next.markerBaseSize &&
    current.showLabels === next.showLabels
  )
    return;
  settings.set(
    subsystemId,
    await saveGraphicSettings(subsystemId, { ...current, ...next }),
  );
}

export const saveMarkerSize = (subsystemId: string, markerBaseSize: number) =>
  saveSettings(subsystemId, {
    markerBaseSize,
    showLabels: currentSettings(subsystemId).showLabels,
  });

/** 儲存一頁的版面：位置連同該頁既有的燈具一起送出，另含子系統的標記設定。 */
export async function saveGraphicLayout(
  subsystemId: string,
  floor: SitePage,
  { positions, markerBaseSize, showLabels }: GraphicLayout,
) {
  await saveSettings(subsystemId, { markerBaseSize, showLabels });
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
