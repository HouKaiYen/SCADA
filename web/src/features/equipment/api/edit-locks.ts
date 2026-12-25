import { useQuery } from '@tanstack/react-query';
import {
  lockRetryMs,
  useClaim,
  watchClaim,
  type ClaimState,
  type LockTarget,
} from '@/shared/edit-lock';
import {
  claimEditLock,
  loadEditLocks,
  releaseEditLock,
} from './edit-locks-source';

export type { ClaimState };

const equipmentLock = (equipmentId: string): LockTarget => ({
  claim: () => claimEditLock(equipmentId),
  release: () => releaseEditLock(equipmentId),
});

/** 編輯某台設備期間持有登記。 */
export const watchEditClaim = (
  equipmentId: string,
  onState: (state: ClaimState) => void,
) => watchClaim(equipmentLock(equipmentId), onState);

/** 設備編輯登記的目前狀態：這個設備由誰持有。 */
export const useEditClaim = (equipmentId: string | undefined) =>
  useClaim(equipmentId, equipmentLock);

/** 全部設備的編輯登記，設備步驟開啟時每 10 秒更新。 */
export function useEditLocks() {
  return useQuery({
    queryKey: ['equipment', 'edit-locks'],
    queryFn: loadEditLocks,
    refetchInterval: lockRetryMs,
    retry: false,
  });
}
