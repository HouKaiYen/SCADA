import { ConflictError } from '@/shared/api';
import type { Displaced } from './placed-equipment';

type ServerItem = {
  readonly id: string;
  readonly name: string;
  readonly subsystemId: string;
  readonly subsystemName: string;
  readonly pageId: string | null;
  readonly pageName: string | null;
  readonly reason: Displaced['reason'];
};

/** 伺服器以仍有設備拒絕儲存時列出的設備；其他錯誤回傳空清單。 */
export function serverDisplaced(
  error: unknown,
  equipmentHref: (equipmentId: string) => string,
) {
  if (!(error instanceof ConflictError) || !Array.isArray(error.equipment))
    return [];
  return (error.equipment as readonly ServerItem[]).map((item) => ({
    equipment: {
      id: item.id,
      name: item.name,
      subsystemId: item.subsystemId,
      pageId: item.pageId ?? '',
    },
    reason: item.reason,
    place: `${item.subsystemName}／${item.pageName ?? '未指定頁面'}`,
    href: equipmentHref(item.id),
  }));
}
