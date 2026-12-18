import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, type ReactNode } from 'react';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { equipmentQuery } from '../api/equipment-queries';
import { currentEquipmentState } from '../api/equipment-snapshot';
import { watchEditCompletion } from '../api/equipment-flush';
import {
  dismissSyncError,
  flushStagedSync,
  registerEquipmentRefetch,
  reloadFromServer,
} from '../api/equipment-sync';
import { problemText, useSyncStatus } from '../api/use-sync-status';

/**
 * 設備與點位載入完成後才顯示內容；只用於可讀取點位的工程人員。
 * 修改立即送到伺服器：儲存中顯示提示；伺服器不接受的點位內容保留在畫面上並列出原因（點位旁也有標記），
 * 被他人更新時保留修改並提供重新讀取，其他失敗則以伺服器的內容重新載入畫面。
 */
export function EquipmentGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const equipment = useQuery(equipmentQuery);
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
      {status.problems.length > 0 && (
        <div className="data-feedback data-feedback--error" role="alert">
          <strong>有 {status.problems.length} 項修改伺服器不接受</strong>
          <ul>
            {status.problems.map((item) => (
              <li
                key={`${item.pointId ?? ''}|${item.field ?? ''}|${item.message}`}
              >
                {pointNameOf(item.pointId) &&
                  `「${pointNameOf(item.pointId)}」`}
                {problemText(item)}
              </li>
            ))}
          </ul>
          <span>已標在對應的點位旁，改對後會自動再送出。</span>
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

const pointNameOf = (pointId?: string) =>
  pointId === undefined
    ? undefined
    : currentEquipmentState().points.find((item) => item.id === pointId)
        ?.pointName;
