import type { BoardPageRef } from '@/features/site';
import type { Equipment, EquipmentData, PagePlacement } from './equipment';

/** 照明、監視、能源管理與電梯有各自的畫面，不放設備標記。 */
const ownScreens = new Set(['lighting', 'surveillance', 'energy', 'elevator']);
export const hasEquipmentPlan = (subsystemId: string) =>
  !ownScreens.has(subsystemId);

const same = (a: PagePlacement, b: PagePlacement) =>
  a.subsystemId === b.subsystemId && a.pageId === b.pageId;

/** 設備的所在頁面：固定出現，警報文字也用它。 */
export const isPrimary = (
  { subsystemId, pageId }: Pick<Equipment, 'subsystemId' | 'pageId'>,
  target: PagePlacement,
) => subsystemId === target.subsystemId && pageId === target.pageId;

type Placed = {
  readonly subsystemId?: string;
  readonly pageId?: string;
  readonly placements?: readonly PagePlacement[];
};

/** 是否出現在某子系統的某一頁：設備的所在頁面，或另外勾選的頁面（可為其他子系統）。 */
export function placedOn(item: Placed, target: PagePlacement) {
  const primary =
    item.subsystemId !== undefined &&
    item.pageId !== undefined &&
    isPrimary({ subsystemId: item.subsystemId, pageId: item.pageId }, target);
  return (
    primary || (item.placements ?? []).some((entry) => same(entry, target))
  );
}

/** 勾選或取消另外出現的頁面。 */
export function setPlaced(
  placements: readonly PagePlacement[] | undefined,
  target: PagePlacement,
  shown: boolean,
): readonly PagePlacement[] {
  const others = (placements ?? []).filter((entry) => !same(entry, target));
  return shown ? [...others, target] : others;
}

/** 放上點位總表的對象 */
export type BoardItemRef = {
  readonly kind: 'equipment' | 'point';
  readonly id: string;
};

/** 點位總表的內容存在總表本身（點位總表功能），由頁面提供讀寫。 */
export type BoardPlacement = {
  /** 該總表的內容是否已讀到 */
  readonly ready: (ref: BoardPageRef) => boolean;
  readonly shows: (ref: BoardPageRef, item: BoardItemRef) => boolean;
  /** 沒有存入時丟出錯誤，訊息可直接顯示 */
  readonly setShows: (
    ref: BoardPageRef,
    item: BoardItemRef,
    shown: boolean,
  ) => Promise<void>;
};

/** 設備目前出現的頁面：所在頁面、另外放置的平面圖頁，以及放了設備或其點位的點位總表。 */
export function equipmentAppears(
  equipment: Equipment,
  data: EquipmentData,
  boards: readonly BoardPageRef[],
  shows: BoardPlacement['shows'],
): PagePlacement[] {
  const points = data.points.filter(
    ({ equipmentId }) => equipmentId === equipment.id,
  );
  const shownBoards = boards
    .filter(
      (ref) =>
        shows(ref, { kind: 'equipment', id: equipment.id }) ||
        points.some((point) => shows(ref, { kind: 'point', id: point.id })),
    )
    .map(({ subsystemId, page }) => ({ subsystemId, pageId: page.id }));
  return [
    { subsystemId: equipment.subsystemId, pageId: equipment.pageId },
    ...(equipment.placements ?? []),
    ...points.flatMap((point) => point.placements ?? []),
    ...shownBoards,
  ].filter(
    (entry, index, all) =>
      all.findIndex(
        (other) =>
          other.subsystemId === entry.subsystemId &&
          other.pageId === entry.pageId,
      ) === index,
  );
}
