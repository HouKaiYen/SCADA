import type { Equipment, PagePlacement } from './io';

/** 照明、監視、能源管理與電梯有各自的畫面，不放設備標記。 */
const ownScreens = new Set(['lighting', 'surveillance', 'energy', 'elevator']);
export const hasEquipmentPlan = (subsystemId: string) =>
  !ownScreens.has(subsystemId);

const same = (a: PagePlacement, b: PagePlacement) =>
  a.subsystemId === b.subsystemId && a.pageId === b.pageId;

/** 設備的所在頁面：固定出現，警報文字也用它。 */
export const isPrimary = (
  { subsystemId, floorId }: Pick<Equipment, 'subsystemId' | 'floorId'>,
  target: PagePlacement,
) => subsystemId === target.subsystemId && floorId === target.pageId;

type Placed = {
  readonly subsystemId?: string;
  readonly floorId?: string;
  readonly placements?: readonly PagePlacement[];
};

/** 是否出現在某子系統的某一頁：設備的所在頁面，或另外勾選的頁面（可為其他子系統）。 */
export function placedOn(item: Placed, target: PagePlacement) {
  const primary =
    item.subsystemId !== undefined &&
    item.floorId !== undefined &&
    isPrimary({ subsystemId: item.subsystemId, floorId: item.floorId }, target);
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
