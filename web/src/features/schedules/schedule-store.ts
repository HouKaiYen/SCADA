import { currentActor } from '@/features/automation/rule-store';
import type { ScheduleDefinition } from './schedule';

/** 預覽中的排程；正式版由伺服器保存並執行。 */
export type Schedule = {
  readonly id: string;
  readonly name: string;
  readonly draft: ScheduleDefinition;
  readonly published?: ScheduleDefinition;
  readonly enabled: boolean;
};

const key = 'scada-preview-schedules';
const changesKey = 'scada-preview-schedule-changes';

const light = 'io-3f-coil-16-迴路 1 開關';
const pir = 'io-1f-discreteInput-0-紅外線 A';
const ahuRun = 'io-b1a-coil-16-啟停';
const ahuSetpoint = 'ddc-01-holdingRegister-0-溫度設定';

function demoSchedules(): Schedule[] {
  const lighting: ScheduleDefinition = {
    mode: 'weekly',
    days: [1, 2, 3, 4, 5],
    targets: [{ pointId: light, arming: false }],
    entries: [
      { time: '18:00', values: [1] },
      { time: '05:00', nextDay: true, values: [0] },
    ],
    holidays: [],
  };
  const security: ScheduleDefinition = {
    mode: 'weekly',
    days: [1, 2, 3, 4, 5],
    targets: [{ pointId: pir, arming: true }],
    entries: [
      { time: '08:00', values: [0] },
      { time: '18:00', values: [1] },
    ],
    holidays: ['2026-12-25'],
  };
  const office: ScheduleDefinition = {
    mode: 'weekly',
    days: [1, 2, 3, 4, 5],
    targets: [
      { pointId: ahuRun, arming: false },
      { pointId: ahuSetpoint, arming: false },
    ],
    entries: [
      { time: '08:00', values: [1, 24] },
      { time: '18:00', values: [0, null] },
    ],
    holidays: [],
  };
  return [
    {
      id: 'demo-lighting',
      name: '公共區照明',
      draft: lighting,
      published: lighting,
      enabled: true,
    },
    {
      id: 'demo-security',
      name: '保全區上下班',
      draft: security,
      published: security,
      enabled: true,
    },
    { id: 'demo-office', name: '辦公區空調', draft: office, enabled: false },
  ];
}

export function loadSchedules(): Schedule[] {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (Array.isArray(stored)) return stored as Schedule[];
  } catch {
    // 讀不到時用示範資料
  }
  return demoSchedules();
}

export function saveSchedules(schedules: readonly Schedule[]) {
  localStorage.setItem(key, JSON.stringify(schedules));
}

export const hasDraft = (schedule: Schedule) =>
  !schedule.published ||
  JSON.stringify(schedule.published) !== JSON.stringify(schedule.draft);

export const emptySchedule = (name: string): Schedule => ({
  id: crypto.randomUUID(),
  name,
  draft: {
    mode: 'weekly',
    days: [1, 2, 3, 4, 5],
    targets: [],
    entries: [{ time: '08:00', values: [] }],
    holidays: [],
  },
  enabled: false,
});

/** 排程的發布、啟停與時間修改紀錄（預覽保存在瀏覽器；正式版寫入伺服器的操作紀錄）。 */
export type ScheduleChange = {
  readonly time: string;
  readonly actor: string;
  readonly schedule: string;
  readonly action: string;
};

export function loadScheduleChanges(): ScheduleChange[] {
  try {
    const stored = JSON.parse(localStorage.getItem(changesKey) ?? '[]');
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
  localStorage.setItem(changesKey, JSON.stringify(next));
}
