import { allows, type GrantPlace, type Grants } from '@/features/auth';

/**
 * 操作人員對一筆排程可做的事（與伺服器相同：全部控制對象都有權限才可以）。
 * editTime 修改時間表並儲存；publish 發布、啟用、停用。控制對象與動作只在工程區修改。
 */
export function scheduleRights(
  grants: Grants | undefined,
  places: readonly GrantPlace[],
) {
  const every = (action: string) =>
    !!grants &&
    (grants.fullAccess ||
      places.every((place) => allows(grants, action, place)));
  return {
    editTime: every('scheduleTime'),
    publish: every('schedulePublish'),
  };
}
