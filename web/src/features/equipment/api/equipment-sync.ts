import { allMessages, ConflictError } from '@/shared/api';
import type { EquipmentData } from '../model/equipment';
import { splitExtras } from './equipment-extras-store';
import { currentEquipmentState } from './equipment-snapshot';
import {
  PointsRejectedError,
  syncEquipment,
  type PointProblem,
} from './equipment-source';

/**
 * 設備與點位的修改立即送到伺服器（依序排隊，每次以伺服器目前的內容比對差異）。
 * - 點位被伺服器拒絕（填錯）：保留畫面上的內容，問題記在對應的點位上；改對後下一次送出成功即清除。
 * - 被他人更新或取得編輯登記（409）：保留畫面內容、不自動覆蓋他人的變更，按「重新讀取」才換成伺服器內容。
 * - 其他失敗：記下原因，以伺服器內容為準重新讀取並遞增 epoch 讓畫面重新載入。
 */
export type SyncStatus = {
  readonly pending: number;
  readonly error?: string;
  readonly problems: readonly PointProblem[];
  readonly conflict: boolean;
  /** 被他人取得編輯登記而擋下時，目前編輯的人 */
  readonly lockedBy?: string;
  readonly epoch: number;
};

let status: SyncStatus = {
  pending: 0,
  problems: [],
  conflict: false,
  epoch: 0,
};
const listeners = new Set<() => void>();
let refetch: () => Promise<unknown> = () => Promise.resolve();
let chain: Promise<void> = Promise.resolve();

const emit = () => listeners.forEach((listener) => listener());
const update = (next: Partial<SyncStatus>) => {
  status = { ...status, ...next };
  emit();
};

export const getSyncStatus = () => status;
export function subscribeSync(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** 由載入設備與點位的元件註冊：儲存後重新讀取伺服器內容。 */
export function registerEquipmentRefetch(fn: () => Promise<unknown>) {
  refetch = fn;
}

export function dismissSyncError() {
  update({ error: undefined });
}

/** 放棄畫面上尚未存入的修改，改顯示伺服器目前的內容。 */
export async function reloadFromServer() {
  staged = undefined;
  await Promise.resolve(refetch()).catch(() => undefined);
  update({
    error: undefined,
    problems: [],
    conflict: false,
    lockedBy: undefined,
    epoch: status.epoch + 1,
  });
}

/** 409 的原因是編輯登記被他人持有時，取出持有者；否則為 undefined。 */
const holderOf = (error: ConflictError) =>
  error.code === 'lockedByOther'
    ? String((error.users as { user?: unknown } | undefined)?.user ?? '')
    : undefined;

const refetchQuietly = () => Promise.resolve(refetch()).catch(() => undefined);

let staged: Pick<EquipmentData, 'equipment' | 'points'> | undefined;

/** 暫存最新的修改，等該項修改完成（離開欄位、選定、按下按鈕）時由 flushStagedSync 送出。 */
export function stageEquipmentSync(
  next: Pick<EquipmentData, 'equipment' | 'points'>,
) {
  staged = next;
}

/** 送出暫存的修改；沒有暫存時什麼都不做。 */
export function flushStagedSync() {
  if (!staged) return;
  const next = staged;
  staged = undefined;
  queueEquipmentSync(next);
}

/** 排入一次修改；設備與點位以外的欄位（瀏覽器暫存的額外欄位）不送伺服器。 */
export function queueEquipmentSync(
  next: Pick<EquipmentData, 'equipment' | 'points'>,
) {
  const { core } = splitExtras(next);
  update({ pending: status.pending + 1 });
  chain = chain.then(async () => {
    try {
      const before = currentEquipmentState();
      await syncEquipment(before, core, before.revisions);
      await refetch();
      update({
        pending: status.pending - 1,
        error: undefined,
        problems: [],
        conflict: false,
        lockedBy: undefined,
      });
    } catch (error) {
      if (error instanceof PointsRejectedError) {
        // 前面的步驟（刪除、新增設備）可能已生效，重新讀取只更新比對基準，不換掉畫面內容
        await refetchQuietly();
        update({
          pending: status.pending - 1,
          error: error.message,
          problems: error.problems,
          conflict: false,
        });
        return;
      }
      if (error instanceof ConflictError) {
        update({
          pending: status.pending - 1,
          error: error.message,
          problems: [],
          conflict: true,
          lockedBy: holderOf(error),
        });
        return;
      }
      const message =
        error instanceof Error
          ? allMessages(error)
              .map((item) => item.message)
              .join('；')
          : '儲存失敗';
      await refetchQuietly();
      update({
        pending: status.pending - 1,
        error: message,
        problems: [],
        conflict: false,
        lockedBy: undefined,
        epoch: status.epoch + 1,
      });
    }
  });
}
