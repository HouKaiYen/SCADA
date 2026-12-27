import { useQueryClient } from '@tanstack/react-query';
import { useItemWrites } from '@/shared/lib';
import {
  deleteSchedule,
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
  const writes = useItemWrites<Schedule>({
    invalidates: [schedulesQuery.queryKey, ['control-targets']],
    savedKey: schedulesQuery.queryKey,
    describeFailure: scheduleFailure,
  });
  const { send, setNotice } = writes;

  async function setEnabled(target: Schedule, enabled: boolean) {
    const failed = await send(target.id, () =>
      setScheduleEnabled(target.id, target.revision, enabled),
    );
    if (failed) return;
    setNotice(`已${enabled ? '啟用' : '停用'}「${target.name}」。`);
  }

  async function save(request: SaveRequest) {
    const { id, name, draft, publish } = request;
    const failed = await send(id, async () => {
      const revision = request.unsaved
        ? await saveDraft(id, request.revision, name, draft)
        : request.revision;
      if (publish) await publishSchedule(id, revision);
    });
    if (failed) return undefined;
    return client
      .getQueryData(schedulesQuery.queryKey)
      ?.find((item) => item.id === id);
  }

  async function remove(target: Schedule, revision: number) {
    const removed = await writes.remove(
      target.id,
      revision > 0 ? () => deleteSchedule(target.id, revision) : undefined,
    );
    if (removed) onRemoved();
  }

  return {
    pending: writes.pending,
    add: writes.add,
    notice: writes.notice,
    failure: writes.failure,
    clearFailure: writes.clearFailure,
    reloads: writes.reloads,
    busy: writes.busy,
    setEnabled,
    save,
    remove,
  };
}
