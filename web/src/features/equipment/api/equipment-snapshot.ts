import { onIdentityReset } from '@/shared/api';
import type { Equipment, PagePlacement, Point } from '../model/equipment';
import type { EquipmentState } from './equipment-source';

/**
 * 已載入的設備與點位（伺服器內容，不含瀏覽器暫存的額外欄位）。
 * 載入完成前為空；`EquipmentGate` 載入後，畫面同步讀取這裡，儲存時與它比對出差異。
 */
const empty: EquipmentState = { equipment: [], points: [], revisions: {} };
let current = empty;
onIdentityReset(() => applyEquipmentState(empty));

export function applyEquipmentState(state: EquipmentState) {
  current = state;
}

export const currentEquipmentState = (): EquipmentState => current;

type MonitoredPage = Pick<EquipmentState, 'equipment' | 'points'> & {
  readonly pageId: string;
  /** 本頁另外放置的設備與點位（所在頁面不在此） */
  readonly placedEquipmentIds: readonly string[];
  readonly placedPointIds: readonly string[];
};

/**
 * 操作員沒有完整的設備清單，只有監控畫面快照提供的設備：
 * 以所載入頁面的內容取代快取中所在頁面在這些頁、或快照帶出的設備與點位，其他設備不動。
 * 快照不含出現頁面，依各頁另外放置的清單標回設備與點位。
 */
export function applyMonitoredPages(
  subsystemId: string,
  pageIds: readonly string[],
  pages: readonly MonitoredPage[],
) {
  const here = (at: PagePlacement) =>
    at.subsystemId === subsystemId && pageIds.includes(at.pageId);
  /** 重新標上出現頁面：先去掉這批頁面的舊標記 */
  const place = <T extends Equipment | Point>(
    item: T,
    ids: 'placedEquipmentIds' | 'placedPointIds',
  ): T => {
    const placements = [
      ...(item.placements ?? []).filter((at) => !here(at)),
      ...pages
        .filter((page) => page[ids].includes(item.id))
        .map(({ pageId }) => ({ subsystemId, pageId })),
    ];
    if (placements.length === 0 && !item.placements) return item;
    return {
      ...item,
      placements: placements.length ? placements : undefined,
    };
  };
  // 同一台設備可能出現在多頁，各頁帶出的點位合在一起
  const byId = <T extends { readonly id: string }>(items: readonly T[]) => [
    ...new Map(items.map((item) => [item.id, item])).values(),
  ];
  // 所在頁面與整台放置的頁面帶出完整設備，優先於只放單一點位的頁面
  const whole = pages.flatMap((page) =>
    page.equipment.filter(
      (item) =>
        (item.subsystemId === subsystemId && item.pageId === page.pageId) ||
        page.placedEquipmentIds.includes(item.id),
    ),
  );
  const equipment = byId([
    ...pages.flatMap((page) => page.equipment),
    ...whole,
  ]);
  const points = byId(pages.flatMap((page) => page.points));
  const loaded = new Set(equipment.map(({ id }) => id));
  const replaced = new Set(
    current.equipment
      .filter((item) => loaded.has(item.id) || here(item))
      .map(({ id }) => id),
  );
  current = {
    ...current,
    equipment: [
      ...current.equipment.filter(({ id }) => !replaced.has(id)),
      ...equipment,
    ].map((item) => place(item, 'placedEquipmentIds')),
    points: [
      ...current.points.filter(({ equipmentId }) => !replaced.has(equipmentId)),
      ...points,
    ].map((item) => place(item, 'placedPointIds')),
  };
}
