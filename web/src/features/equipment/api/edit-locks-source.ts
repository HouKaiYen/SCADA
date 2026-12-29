import { api, clientId, send } from '@/shared/api';
import { claimResult } from '@/shared/edit-lock';

/** 某台設備目前的編輯登記；mine 表示是這個瀏覽器分頁持有。 */
export type EditLock = {
  readonly equipmentId: string;
  readonly user: string;
  readonly mine: boolean;
};

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};

/** 讀取全部有效的編輯登記。 */
export async function loadEditLocks(): Promise<EditLock[]> {
  const items = await send(api.GET('/api/equipment/locks'));
  return (Array.isArray(items) ? items : []).map((item) => {
    const lock = record(item);
    return {
      equipmentId: String(lock.equipmentId),
      user: String(lock.user),
      mine: lock.client === clientId,
    };
  });
}

/** 取得或續期；他人持有時回報持有者。 */
export const claimEditLock = (equipmentId: string) =>
  claimResult(
    send(
      api.PUT('/api/equipment/{id}/lock', {
        params: { path: { id: equipmentId } },
      }),
    ),
  );

export async function releaseEditLock(equipmentId: string) {
  await send(
    api.DELETE('/api/equipment/{id}/lock', {
      params: { path: { id: equipmentId } },
      // 重新整理或關閉分頁時請求仍會送達，不會被自己的登記擋住
      keepalive: true,
    }),
  );
}

/** 強制接手（管理員）。 */
export async function takeOverEditLock(equipmentId: string) {
  await send(
    api.PUT('/api/equipment/{id}/lock', {
      params: { path: { id: equipmentId } },
      body: { takeover: true },
    }),
  );
}
