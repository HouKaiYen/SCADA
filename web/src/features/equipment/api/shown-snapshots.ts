import { onIdentityReset } from '@/shared/api';
import { applyMonitoredPages } from './equipment-snapshot';
import { updateReadings } from './equipment-store';
import type { ScreenSnapshot } from './screen-source';

/** 一個畫面要顯示的頁面與它們的快照。 */
export type PageScreens = {
  readonly subsystemId: string;
  readonly pages: readonly {
    readonly pageId: string;
    readonly screen: ScreenSnapshot;
  }[];
  /** 以快照的設備取代快取；工程人員已有完整的設備清單，只更新讀值 */
  readonly applyEquipment: boolean;
};

/** 共用的設備與讀值目前放的是哪些頁的快照。 */
let shown: PageScreens | undefined;
const listeners = new Set<() => void>();
/** 已放進讀值表的快照；之後讀值由即時推送更新，換回該頁時不可再以快照的舊值蓋掉。 */
let applied = new WeakSet<ScreenSnapshot>();

function setShown(next: PageScreens | undefined) {
  shown = next;
  listeners.forEach((listener) => listener());
}
onIdentityReset(() => {
  applied = new WeakSet();
  setShown(undefined);
});

export const shownScreens = () => shown;

export function subscribeShownScreens(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** 離開圖控後其他畫面會改動共用的讀值，下次進入要重新套用。 */
export const forgetShownScreens = () => setShown(undefined);

export const samePages = (a: PageScreens | undefined, b: PageScreens) =>
  a !== undefined &&
  a.subsystemId === b.subsystemId &&
  a.applyEquipment === b.applyEquipment &&
  a.pages.length === b.pages.length &&
  a.pages.every(({ pageId }, index) => pageId === b.pages[index].pageId);

/**
 * 把要顯示的頁面放進共用的設備與讀值，已是這些快照時不動作。設備換成這些頁的內容；讀值只更新這些頁的點位。
 */
export function showScreens(next: PageScreens) {
  const same = samePages(shown, next);
  if (
    same &&
    next.pages.every(
      ({ screen }, index) => screen === shown!.pages[index].screen,
    )
  )
    return;
  if (next.applyEquipment)
    applyMonitoredPages(
      next.subsystemId,
      next.pages.map(({ pageId }) => pageId),
      next.pages.map(({ pageId, screen }) => ({ ...screen, pageId })),
    );
  for (const { screen } of next.pages) {
    if (applied.has(screen)) continue;
    applied.add(screen);
    // 換到另一頁時快照可能是先前預抓的，保留已收到的較新推送；之後重讀的快照一律為準
    updateReadings(screen, !same);
  }
  setShown(next);
}
