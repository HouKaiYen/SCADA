import { useState } from 'react';
import type { Schedule } from '../api/schedule-api';
import { toApiDefinition } from '../api/schedule-conversion';
import type { ScheduleDefinition } from '../model/schedule';

const contentOf = (title: string, definition: ScheduleDefinition) =>
  JSON.stringify(toApiDefinition(title, definition));

/** 排程的編輯中草稿，以及伺服器內容更新時的合併方式。 */
export function useScheduleDraft(schedule: Schedule, onEdit: () => void) {
  // 編輯所依據的版本：儲存時帶回它的修訂號，他人改過內容就會被伺服器拒絕
  const [base, setBase] = useState(schedule);
  const [name, setName] = useState(schedule.name);
  const [draft, setDraft] = useState(schedule.draft);
  const [saved, setSaved] = useState('');
  const edited = contentOf(name, draft);
  const dirty = edited !== contentOf(base.name, base.draft);
  if (schedule !== base && schedule.revision !== base.revision) {
    const server = contentOf(schedule.name, schedule.draft);
    if (!dirty || server === edited) {
      setBase(schedule);
      setName(schedule.name);
      setDraft(schedule.draft);
    } else if (server === contentOf(base.name, base.draft)) {
      // 只有啟停或發布狀態改變，保留尚未儲存的修改
      setBase(schedule);
    }
  }

  const touch = () => {
    setSaved('');
    onEdit();
  };

  return {
    revision: base.revision,
    name,
    draft,
    dirty,
    unsaved: dirty || base.revision === 0,
    saved,
    setSaved,
    rename: (next: string) => {
      setName(next);
      touch();
    },
    change: (next: ScheduleDefinition) => {
      setDraft(next);
      touch();
    },
    /** 以伺服器回傳的排程為新的編輯基準 */
    reset: (result: Schedule) => {
      setBase(result);
      setName(result.name);
      setDraft(result.draft);
    },
  };
}
