import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Fragment,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { equipmentQuery } from '../api/equipment-queries';
import {
  dismissSyncError,
  getSyncStatus,
  registerEquipmentRefetch,
  subscribeSync,
} from '../api/equipment-sync';

/**
 * 設備與點位載入完成後才顯示內容；只用於可讀取點位的工程人員。
 * 修改立即送到伺服器：儲存中顯示提示，失敗時列出原因並讓畫面以伺服器的內容重新載入。
 */
export function EquipmentGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const equipment = useQuery(equipmentQuery);
  const status = useSyncExternalStore(subscribeSync, getSyncStatus);

  useEffect(() => {
    registerEquipmentRefetch(() =>
      queryClient.refetchQueries({ queryKey: equipmentQuery.queryKey }),
    );
  }, [queryClient]);

  if (!equipment.data) {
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
      {status.error && (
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
        <output className="data-feedback" aria-live="polite">
          儲存中…
        </output>
      )}
      <Fragment key={status.epoch}>{children}</Fragment>
    </>
  );
}
