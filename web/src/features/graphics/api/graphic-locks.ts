import { useQuery } from '@tanstack/react-query';
import { api, clientId, send } from '@/shared/api';
import { claimResult, lockRetryMs, type LockTarget } from '@/shared/edit-lock';

/** 圖控頁面登記的代號：子系統加頁面。 */
export const graphicLockKey = (subsystemId: string, pageId: string) =>
  `${subsystemId}/${pageId}`;

const lockPath = '/api/subsystem-graphics/{subsystemId}/pages/{pageId}/lock';

export function graphicLock(key: string): LockTarget {
  const [subsystemId, pageId] = key.split('/');
  const params = { path: { subsystemId, pageId } };
  return {
    claim: () => claimResult(send(api.PUT(lockPath, { params }))),
    release: async () => {
      // keepalive：重新整理或關閉分頁時請求仍會送達，不會被自己的登記擋住
      await send(api.DELETE(lockPath, { params, keepalive: true }));
    },
  };
}

/** 強制接手（工程人員）。 */
export async function takeOverGraphicLock(subsystemId: string, pageId: string) {
  await send(
    api.PUT(lockPath, {
      params: { path: { subsystemId, pageId } },
      body: { takeover: true },
    }),
  );
}

/** 這個子系統中被他人持有的頁面與持有者。 */
export async function loadGraphicLocks(
  subsystemId: string,
): Promise<Record<string, string>> {
  const items = await send(api.GET('/api/subsystem-graphics/locks'));
  const holders: Record<string, string> = {};
  for (const item of Array.isArray(items) ? items : []) {
    const lock = item as Record<string, unknown>;
    if (lock.subsystemId === subsystemId && lock.client !== clientId)
      holders[String(lock.pageId)] = String(lock.user);
  }
  return holders;
}

/** 頁面清單上的編輯者標示，圖控編輯開啟時每 10 秒更新。 */
export function useGraphicLocks(subsystemId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['subsystem-graphics', 'edit-locks', subsystemId],
    queryFn: () => loadGraphicLocks(subsystemId),
    refetchInterval: lockRetryMs,
    retry: false,
    enabled,
  }).data;
}
