import type { ReactNode } from 'react';
import { PageSaveLock } from '@/shared/ui';
import { EditLockNotice, useClaim } from '@/shared/edit-lock';
import {
  graphicLock,
  graphicLockKey,
  takeOverGraphicLock,
} from '../api/graphic-locks';

/** 圖控編輯期間登記這個頁面；他人持有時整個編輯區唯讀。 */
export function GraphicLockScope({
  subsystemId,
  pageId,
  ownName,
  canTakeOver,
  dirty,
  onRefresh,
  children,
}: {
  subsystemId: string;
  pageId: string;
  ownName?: string;
  canTakeOver: boolean;
  /** 畫面上有尚未儲存的修改 */
  dirty: boolean;
  /** 重新讀取伺服器上的版面，放棄畫面上的修改 */
  onRefresh: () => void;
  children: ReactNode;
}) {
  const { state, recheck } = useClaim(
    graphicLockKey(subsystemId, pageId),
    graphicLock,
    // 對方改過的內容要先讀回來；有未儲存的修改時保留，由版本檢查把關
    () => {
      if (!dirty) onRefresh();
    },
  );
  return (
    <>
      <EditLockNotice
        subject="這個頁面"
        state={state}
        ownName={ownName}
        canTakeOver={canTakeOver}
        onTakeOver={() =>
          void takeOverGraphicLock(subsystemId, pageId).then(recheck, recheck)
        }
      >
        {dirty && (
          <span>
            尚未儲存的修改仍保留在畫面上，不會自動送出；重新讀取會放棄這些修改。
          </span>
        )}
        <button type="button" onClick={onRefresh}>
          重新讀取
        </button>
      </EditLockNotice>
      <div className="edit-lock-scope" inert={state.status === 'blocked'}>
        <PageSaveLock locked={state.status === 'blocked'}>
          {children}
        </PageSaveLock>
      </div>
    </>
  );
}
