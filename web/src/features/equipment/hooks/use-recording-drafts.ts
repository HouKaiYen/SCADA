import { useEffect, useRef, useState } from 'react';
import { releaseEditLock } from '../api/edit-locks-source';
import { useSyncStatus } from '../api/use-sync-status';
import type { EquipmentData, Point } from '../model/equipment';
import {
  applyRecording,
  draftProblem,
  historyOf,
  recordingDraft,
  sameHistory,
  type RecordingDraft,
} from '../model/point-recording';

/** 各點位編輯中的記錄方式；儲存前不寫入，任一列有問題時全部不儲存。 */
export function useRecordingDrafts(
  data: EquipmentData,
  points: readonly Point[],
  onChange: (next: EquipmentData) => void,
) {
  const [drafts, setDrafts] = useState<ReadonlyMap<string, RecordingDraft>>(
    new Map(),
  );
  const [savedCount, setSavedCount] = useState(0);
  const { problems, conflict, error, pending } = useSyncStatus();

  // 寫入會登記為編輯中；這一頁不停留在個別設備，存完就釋放，不擋其他人編輯
  const written = useRef<string[]>([]);
  const saving = pending > 0;
  useEffect(() => {
    if (!saving) return;
    return () => {
      // 釋放失敗時登記會自動逾時
      for (const id of written.current.splice(0))
        void releaseEditLock(id).catch(() => undefined);
    };
  }, [saving]);

  const draftOf = (point: Point) =>
    drafts.get(point.id) ?? recordingDraft(point.history);
  const isChanged = (point: Point) => {
    const draft = drafts.get(point.id);
    return (
      !!draft &&
      (!!draftProblem(draft) || !sameHistory(historyOf(draft), point.history))
    );
  };
  const changed = points.filter(isChanged);

  return {
    draftOf,
    isChanged,
    changed,
    problems,
    invalid: changed.some((point) => draftProblem(draftOf(point))),
    // 儲存中或沒存入時不顯示已儲存；原因由頁面上方或下方的錯誤說明
    notice:
      savedCount > 0 && !saving && !conflict && !error && !problems.length
        ? `已儲存 ${savedCount} 個點位`
        : '',
    edit(ids: readonly string[], draft: RecordingDraft) {
      setDrafts(new Map([...drafts, ...ids.map((id) => [id, draft] as const)]));
      setSavedCount(0);
    },
    cancel: () => setDrafts(new Map()),
    save() {
      written.current = [
        ...new Set(changed.map(({ equipmentId }) => equipmentId)),
      ];
      onChange(
        applyRecording(
          data,
          new Map(
            changed.map((point) => [point.id, historyOf(draftOf(point))]),
          ),
        ),
      );
      setSavedCount(changed.length);
      setDrafts(new Map());
    },
  };
}
