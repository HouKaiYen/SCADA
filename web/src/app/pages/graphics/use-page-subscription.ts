import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { applyScreenChanges } from '@/features/equipment';
import { pointBoardKey } from '@/features/point-board';
import { useScreenSubscription } from '@/shared/realtime';

/** 訂閱目前頁面的即時讀值；讀值存在共用的讀值表，套用後以計數重新繪製。 */
export function usePageSubscription({
  subsystemId,
  pageId,
  editing,
  onSnapshotRequired,
}: {
  subsystemId: string;
  pageId: string;
  editing: boolean;
  /** 即時推送要求重讀快照 */
  onSnapshotRequired: () => void;
}) {
  const client = useQueryClient();
  const [, setPushes] = useState(0);
  useScreenSubscription(`page:${subsystemId}:${pageId}`, {
    onChanges: ({ changes }) => {
      if (applyScreenChanges(changes)) setPushes((count) => count + 1);
    },
    onSnapshotRequired: () => {
      onSnapshotRequired();
      // 點位總表的分區與格子也可能被改過；編輯中不重讀，避免影響尚未儲存的修改
      if (editing) return;
      void client.invalidateQueries({
        queryKey: pointBoardKey(subsystemId, pageId),
      });
    },
  });
}
