import { hasPages, subsystems } from '@/features/subsystems';
import { ConflictError } from '@/shared/api';
import { type SiteSettings } from '../api/site-source';
import {
  displacedEquipment,
  type DisplacedRow,
  type PlacedEquipment,
} from './placed-equipment';
import { serverDisplaced } from './server-displaced';
import { serverLayouts } from './server-layouts';

export const subsystemName = (id: string) =>
  subsystems.find((item) => item.id === id)?.name ?? id;

/** 啟用且分頁的子系統至少要配置一個頁面；回傳各子系統的錯誤。 */
export function subsystemErrors(
  draft: Pick<SiteSettings, 'enabled' | 'subsystemPages'>,
) {
  return Object.fromEntries(
    subsystems
      .filter(
        ({ id }) =>
          draft.enabled[id] &&
          hasPages(id) &&
          (draft.subsystemPages[id] ?? []).length === 0,
      )
      .map(({ id }) => [id, '已啟用的子系統至少需配置一個頁面']),
  );
}

/** 這次變更會影響的設備；位置以已儲存的設定顯示，頁面可能已從草稿刪除。 */
export function displacedRows(
  equipment: readonly (PlacedEquipment & { readonly name: string })[],
  saved: SiteSettings,
  draft: SiteSettings,
  equipmentHref: (id: string) => string,
): DisplacedRow[] {
  return displacedEquipment(equipment, saved, draft).map((item) => {
    const { id, subsystemId, pageId } = item.equipment;
    const floor = saved.pages.find((entry) => entry.id === pageId);
    return {
      ...item,
      place: `${subsystemName(subsystemId)}／${floor?.name ?? '未指定頁面'}`,
      href: equipmentHref(id),
    };
  });
}

/** 伺服器拒絕儲存的原因，決定畫面接著要做什麼。 */
export type SaveRefusal =
  /** 仍有設備在使用要移除的子系統或頁面 */
  | { readonly kind: 'equipment'; readonly rows: DisplacedRow[] }
  /** 會刪除圖控版面，須先確認 */
  | { readonly kind: 'layouts'; readonly places: readonly string[] }
  /** 他人已先修改，由衝突提示處理 */
  | { readonly kind: 'conflict' }
  | { readonly kind: 'rejected' };

export function saveRefusal(
  error: unknown,
  equipmentHref: (id: string) => string,
): SaveRefusal {
  const rows = serverDisplaced(error, equipmentHref);
  if (rows.length > 0) return { kind: 'equipment', rows };
  const places = serverLayouts(error);
  if (places.length > 0) return { kind: 'layouts', places };
  return { kind: error instanceof ConflictError ? 'conflict' : 'rejected' };
}
