import { allMessages } from '@/shared/api';
import type { EquipmentData } from '../model/equipment';
import { splitExtras } from './equipment-extras-store';
import { currentEquipmentState } from './equipment-snapshot';
import { syncEquipment } from './equipment-source';

/**
 * 設備與點位的修改立即送到伺服器（依序排隊，每次以伺服器目前的內容比對差異）。
 * 失敗時記下原因、以伺服器的內容為準重新讀取，並遞增 epoch 讓畫面重新載入。
 */
export type SyncStatus = {
  readonly pending: number;
  readonly error?: string;
  readonly epoch: number;
};

let status: SyncStatus = { pending: 0, epoch: 0 };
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

/** 排入一次修改；設備與點位以外的欄位（瀏覽器暫存的額外欄位）不送伺服器。 */
export function queueEquipmentSync(
  next: Pick<EquipmentData, 'equipment' | 'points'>,
) {
  const { core } = splitExtras(next);
  update({ pending: status.pending + 1, error: undefined });
  chain = chain.then(async () => {
    try {
      const before = currentEquipmentState();
      await syncEquipment(before, core, before.revisions);
      await refetch();
      update({ pending: status.pending - 1 });
    } catch (error) {
      const message =
        error instanceof Error
          ? allMessages(error)
              .map((item) => item.message)
              .join('；')
          : '儲存失敗';
      await Promise.resolve(refetch()).catch(() => undefined);
      update({
        pending: status.pending - 1,
        error: message,
        epoch: status.epoch + 1,
      });
    }
  });
}
