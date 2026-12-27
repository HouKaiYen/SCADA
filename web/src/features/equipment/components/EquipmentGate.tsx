import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, type ReactNode } from 'react';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { equipmentQuery } from '../api/equipment-queries';
import { watchEditCompletion } from '../api/equipment-flush';
import {
  dismissSyncError,
  flushStagedSync,
  registerEquipmentRefetch,
  reloadFromServer,
} from '../api/equipment-sync';
import { useSyncStatus } from '../api/use-sync-status';

/**
 * 需要完整資料的頁面，設備與點位載入完成後才顯示內容；其他頁面直接顯示，已載入過的沿用並照常更新。
 * 只用於可讀取點位的工程人員。
 * 修改立即送到伺服器：儲存中顯示提示；伺服器不接受的點位內容保留在畫面上，原因只標在對應的欄位與點位列旁（頁面上方不另設橫幅），
 * 被他人更新時保留修改並提供重新讀取，其他失敗則以伺服器的內容重新載入畫面。
 */
export function EquipmentGate({
  children,
  needed = true,
  passive = false,
}: {
  children: ReactNode;
  /** 目前頁面是否需要完整資料 */
  needed?: boolean;
  /** 僅供查看：不讀取工程資料；先前載入的沿用 */
  passive?: boolean;
}) {
  const queryClient = useQueryClient();
  const loaded =
    queryClient.getQueryData(equipmentQuery.queryKey) !== undefined;
  const equipment = useQuery({
    ...equipmentQuery,
    enabled: !passive && (needed || loaded),
  });
  const status = useSyncStatus();

  useEffect(() => {
    registerEquipmentRefetch(() =>
      queryClient.refetchQueries({ queryKey: equipmentQuery.queryKey }),
    );
  }, [queryClient]);

  // 修改完成時才送出；離開這個畫面時把還沒送出的修改一併送出
  useEffect(() => {
    const stop = watchEditCompletion(flushStagedSync);
    return () => {
      stop();
      flushStagedSync();
    };
  }, []);

  if (!equipment.data) {
    if (passive || !needed) return children;
    if (equipment.isError)
      return (
        <LoadError
          what="設備與點位"
          error={equipment.error}
          onRetry={() => void equipment.refetch()}
        />
      );
    return <LoadingBlock what="設備與點位" minHeight={200} />;
  }

  return (
    <>
      {status.conflict && (
        <div className="data-feedback data-feedback--error" role="alert">
          <strong>
            {status.lockedBy
              ? `「${status.lockedBy}」正在編輯這台設備`
              : '設定已被其他人更新'}
          </strong>
          <span>你的修改還沒存入，畫面上的內容保留不動。</span>
          <button type="button" onClick={() => void reloadFromServer()}>
            重新讀取
          </button>
        </div>
      )}
      {status.error && !status.conflict && status.problems.length === 0 && (
        <div className="data-feedback data-feedback--error" role="alert">
          <strong>修改未儲存</strong>
          <span>{status.error}</span>
          <span>畫面已改為顯示伺服器目前的內容。</span>
          <button type="button" onClick={dismissSyncError}>
            知道了
          </button>
        </div>
      )}
      {status.pending > 0 && (
        <output
          className="data-feedback data-feedback--saving"
          aria-live="polite"
        >
          儲存中…
        </output>
      )}
      <Fragment key={status.epoch}>{children}</Fragment>
    </>
  );
}
