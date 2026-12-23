import { api, clientId, ConflictError, send } from '@/shared/api';

/** 某台設備目前的編輯登記；mine 表示是這個瀏覽器分頁持有。 */
export type EditLock = {
  readonly equipmentId: string;
  readonly user: string;
  readonly mine: boolean;
};

/** 取得或續期的結果：自己持有，或被某人持有。 */
export type ClaimResult =
  { readonly held: true } | { readonly held: false; readonly holder: string };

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

/** 取得或續期；他人持有時回報持有者，其他錯誤照常丟出。 */
export async function claimEditLock(equipmentId: string): Promise<ClaimResult> {
  try {
    await send(
      api.PUT('/api/equipment/{id}/lock', {
        params: { path: { id: equipmentId } },
      }),
    );
    return { held: true };
  } catch (error) {
    if (error instanceof ConflictError && error.code === 'lockedByOther')
      return { held: false, holder: String(record(error.users).user ?? '') };
    throw error;
  }
}

export async function releaseEditLock(equipmentId: string) {
  await send(
    api.DELETE('/api/equipment/{id}/lock', {
      params: { path: { id: equipmentId } },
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
