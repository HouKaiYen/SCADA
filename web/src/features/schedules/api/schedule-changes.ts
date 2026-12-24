import { currentActor } from '@/features/auth';

/**
 * 排程的發布、啟停與時間修改紀錄，供「操作紀錄」頁顯示修改前後的時間表。
 * 伺服器的稽核尚未保存修改前後的內容，因此仍只記在本瀏覽器。
 */
export type ScheduleChange = {
  readonly time: string;
  readonly actor: string;
  readonly schedule: string;
  readonly action: string;
};

const key = 'scada-preview-schedule-changes';

export function loadScheduleChanges(): ScheduleChange[] {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(stored) ? (stored as ScheduleChange[]) : [];
  } catch {
    return [];
  }
}

export function recordScheduleChange(schedule: string, action: string) {
  const next = [
    { time: new Date().toISOString(), actor: currentActor(), schedule, action },
    ...loadScheduleChanges(),
  ].slice(0, 50);
  localStorage.setItem(key, JSON.stringify(next));
}
