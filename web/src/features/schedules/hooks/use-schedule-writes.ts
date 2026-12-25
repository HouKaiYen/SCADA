import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  deleteSchedule,
  isStale,
  publishSchedule,
  saveDraft,
  scheduleFailure,
  schedulesQuery,
  setScheduleEnabled,
  type Schedule,
} from '../api/schedule-api';
import type { SaveRequest } from '../components/ScheduleEditor';

/** 排程的寫入操作，以及尚未存到伺服器的新排程、失敗原因與結果提示。 */
export function useScheduleWrites(onRemoved: () => void) {
  const client = useQueryClient();
  const [pending, setPending] = useState<readonly Schedule[]>([]);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState<{ id: string; text: string }>();
  // 他人改過的排程重新讀取後，編輯畫面整個換成伺服器的內容
  const [reloads, setReloads] = useState(0);
  const write = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSettled: () =>
      Promise.all(
        [schedulesQuery.queryKey, ['control-targets']].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      ),
  });

  /** 送出寫入；失敗時回傳 false 並在該排程旁顯示原因 */
  async function send(id: string, action: () => Promise<unknown>) {
    setFailure(undefined);
    setNotice('');
    try {
      await write.mutateAsync(action);
      return true;
    } catch (error) {
      setFailure({ id, text: scheduleFailure(error) });
      if (isStale(error)) {
        setPending((items) => items.filter((item) => item.id !== id));
        setReloads((count) => count + 1);
      }
      return false;
    } finally {
      // 已存到伺服器的新排程改由清單提供
      const saved = client.getQueryData(schedulesQuery.queryKey) ?? [];
      setPending((items) =>
        items.filter(({ id }) => !saved.some((item) => item.id === id)),
      );
    }
  }

  async function setEnabled(target: Schedule, enabled: boolean) {
    const done = await send(target.id, () =>
      setScheduleEnabled(target.id, target.revision, enabled),
    );
    if (!done) return;
    setNotice(`已${enabled ? '啟用' : '停用'}「${target.name}」。`);
  }

  async function save(request: SaveRequest) {
    const { id, name, draft, publish } = request;
    const done = await send(id, async () => {
      const revision = request.unsaved
        ? await saveDraft(id, request.revision, name, draft)
        : request.revision;
      if (publish) await publishSchedule(id, revision);
    });
    if (!done) return undefined;
    return client
      .getQueryData(schedulesQuery.queryKey)
      ?.find((item) => item.id === id);
  }

  async function remove(target: Schedule, revision: number) {
    if (revision > 0) {
      const done = await send(target.id, () =>
        deleteSchedule(target.id, revision),
      );
      if (!done) return;
    }
    setPending((items) => items.filter((item) => item.id !== target.id));
    onRemoved();
  }

  return {
    pending,
    add: (next: Schedule) => setPending((items) => [...items, next]),
    notice,
    failure,
    clearFailure: () => setFailure(undefined),
    reloads,
    busy: write.isPending,
    setEnabled,
    save,
    remove,
  };
}
