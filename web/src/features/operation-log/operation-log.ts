import {
  loadToggles,
  type ToggleRecord,
} from '@/features/automation/rule-store';
import {
  loadScheduleChanges,
  type ScheduleChange,
} from '@/features/schedules/schedule-store';

export type OperationSource = 'manual' | 'schedule' | 'rule';

export type OperationResult = '成功' | '失敗' | '逾時' | '未執行' | '錯過執行';

/** 一筆操作紀錄：誰（或哪個排程、連動）在何時對什麼做了什麼，結果如何。 */
export type OperationRecord = {
  readonly id: string;
  /** ISO 時間 */
  readonly time: string;
  readonly source: OperationSource;
  /** 操作人帳號，或排程、規則名稱 */
  readonly actor: string;
  /** 設備－點位，或規則、排程本身 */
  readonly target: string;
  /** 動作或寫入值（以狀態文字顯示） */
  readonly action: string;
  readonly result: OperationResult;
  /** 未成功時的原因，或補充說明（例如被後續指令覆蓋） */
  readonly reason?: string;
  /** 排程或連動原定的執行時間（錯過或未執行時） */
  readonly scheduledAt?: string;
};

export const sourceNames: Record<OperationSource, string> = {
  manual: '手動',
  schedule: '排程',
  rule: '連動',
};

export const results: readonly OperationResult[] = [
  '成功',
  '失敗',
  '逾時',
  '未執行',
  '錯過執行',
];

const at = (day: number, time: string) => {
  const date = new Date();
  date.setDate(date.getDate() - day);
  const [h, m] = time.split(':').map(Number);
  date.setHours(h, m, 0, 0);
  return date.toISOString();
};

/** 預覽的示範紀錄，涵蓋三種來源與各種未成功的情況。 */
export function demoRecords(): OperationRecord[] {
  return [
    {
      id: 'd1',
      time: at(0, '09:00'),
      source: 'manual',
      actor: '王小明',
      target: '空調箱 AHU-01－啟停',
      action: '啟動',
      result: '成功',
      reason: '09:00 被連動「火警停空調」覆蓋',
    },
    {
      id: 'd2',
      time: at(0, '09:00'),
      source: 'rule',
      actor: '火警停空調',
      target: '空調箱 AHU-01－啟停',
      action: '停止（成立時）',
      result: '成功',
    },
    {
      id: 'd3',
      time: at(0, '09:00'),
      source: 'rule',
      actor: '火警停空調',
      target: '火警停空調',
      action: '寫入紀錄：火警連動：空調箱 AHU-01 停止運轉',
      result: '成功',
    },
    {
      id: 'd4',
      time: at(0, '07:40'),
      source: 'rule',
      actor: '下班有人開走廊燈',
      target: '公共照明 L-3F－迴路 1 開關',
      action: '開（成立時）',
      result: '成功',
    },
    {
      id: 'd5',
      time: at(0, '06:15'),
      source: 'rule',
      actor: '回風高溫排風與降溫',
      target: '排風機 EF-01－啟停',
      action: '啟動（成立時）',
      result: '未執行',
      reason: '輸入資料不可用：空調箱 AHU-01－回風溫度',
    },
    {
      id: 'd6',
      time: at(1, '18:00'),
      source: 'schedule',
      actor: '公共區照明',
      target: '公共照明 L-3F－迴路 1 開關',
      action: '開',
      result: '逾時',
      reason: '設備回饋逾時：迴路 1 狀態未在時限內變為開',
    },
    {
      id: 'd7',
      time: at(1, '08:20'),
      source: 'schedule',
      actor: '保全區上下班',
      target: '3F 保全區－紅外線 A 警報開關',
      action: '警報關閉',
      result: '錯過執行',
      reason: '伺服器 07:50–08:20 停機，恢復後不補做',
      scheduledAt: at(1, '08:00'),
    },
    {
      id: 'd8',
      time: at(2, '08:00'),
      source: 'schedule',
      actor: '保全區上下班',
      target: '3F 保全區－紅外線 A 警報開關',
      action: '警報關閉',
      result: '未執行',
      reason: '假日例外',
      scheduledAt: at(2, '08:00'),
    },
    {
      id: 'd9',
      time: at(2, '14:30'),
      source: 'manual',
      actor: '管委會主委',
      target: '排程「公共區照明」',
      action: '時間 18:00 改為 17:30 並發布',
      result: '成功',
    },
    {
      id: 'd10',
      time: at(3, '10:05'),
      source: 'manual',
      actor: '李工程師',
      target: '冰水主機 CH-01－啟停',
      action: '啟動',
      result: '失敗',
      reason: '通訊中斷：BACnet 設備無回應',
    },
  ];
}

/** 連動開關紀錄轉為操作紀錄（手動操作，對象為規則或總開關）。 */
export const fromToggle = (
  record: ToggleRecord,
  index: number,
): OperationRecord => ({
  id: `toggle-${index}-${record.time}`,
  time: record.time,
  source: 'manual',
  actor: record.actor,
  target:
    record.target === '連動總開關' ? '連動總開關' : `連動「${record.target}」`,
  action: record.action,
  result: '成功',
});

/** 排程的發布、啟停與時間修改轉為操作紀錄。 */
export const fromScheduleChange = (
  change: ScheduleChange,
  index: number,
): OperationRecord => ({
  id: `schedule-${index}-${change.time}`,
  time: change.time,
  source: 'manual',
  actor: change.actor,
  target: `排程「${change.schedule}」`,
  action: change.action,
  result: '成功',
});

export function loadRecords(): OperationRecord[] {
  return [
    ...loadToggles().map(fromToggle),
    ...loadScheduleChanges().map(fromScheduleChange),
    ...demoRecords(),
  ].sort((a, b) => b.time.localeCompare(a.time));
}

export type RecordFilter = {
  readonly source?: OperationSource;
  readonly result?: OperationResult;
  /** 比對操作人、排程或規則名稱、對象 */
  readonly text?: string;
  /** YYYY-MM-DD，含當天 */
  readonly from?: string;
  readonly to?: string;
};

const localDate = (iso: string) => {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export function filterRecords(
  records: readonly OperationRecord[],
  filter: RecordFilter,
): OperationRecord[] {
  const text = filter.text?.trim();
  return records.filter(
    (record) =>
      (!filter.source || record.source === filter.source) &&
      (!filter.result || record.result === filter.result) &&
      (!text ||
        [record.actor, record.target, record.action].some((field) =>
          field.includes(text),
        )) &&
      (!filter.from || localDate(record.time) >= filter.from) &&
      (!filter.to || localDate(record.time) <= filter.to),
  );
}
