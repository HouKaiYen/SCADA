export type OperationSource = 'manual' | 'schedule' | 'rule' | 'loadShedding';

export type OperationResult =
  'success' | 'failed' | 'timeout' | 'skipped' | 'missed';

/** GET /api/operation-log 的一筆紀錄；動作、結果與原因是代碼，畫面上轉成中文。 */
export type OperationEntry = {
  readonly id: string;
  /** ISO 時間 */
  readonly at: string;
  readonly source: OperationSource;
  /** 操作人帳號，或排程、規則名稱 */
  readonly actor: string;
  /** 設備－點位，或規則、排程本身 */
  readonly target: string;
  /** control、arming、log、rule，或受稽核的操作代碼 */
  readonly action: string;
  readonly value: number | null;
  readonly valueText: string | null;
  readonly result: OperationResult;
  readonly reason: string | null;
  readonly detail: string | null;
  /** 排程原定的執行時間（錯過或未執行時） */
  readonly scheduledAt: string | null;
};

export const sourceNames: Record<OperationSource, string> = {
  manual: '手動',
  schedule: '排程',
  rule: '連動',
  loadShedding: '需量卸載',
};

export const resultNames: Record<OperationResult, string> = {
  success: '成功',
  failed: '失敗',
  timeout: '逾時',
  skipped: '未執行',
  missed: '錯過執行',
};

export const sources = Object.keys(sourceNames) as OperationSource[];
export const results = Object.keys(resultNames) as OperationResult[];

const operationNames: Record<string, string> = {
  'schedule.publish': '發布排程',
  'schedule.enable': '啟用',
  'schedule.disable': '停用',
  'schedule.delete': '刪除排程',
  'control.interlock-publish': '發布連動',
  'control.interlock-enable': '啟用',
  'control.interlock-disable': '停用',
  'control.interlock-delete': '刪除連動',
  'control.interlock-pause-all': '全部暫停',
  'control.interlock-resume-all': '恢復運作',
  'alarm.acknowledge': '確認警報',
  release: '交還設備自動控制',
};

const reasonNames: Record<string, string> = {
  holiday: '假日例外',
  invalidTarget: '對象無效',
  forbidden: '沒有權限',
  superseded: '被後續指令覆蓋',
  writeFailed: '寫入失敗',
  trialEnded: '試用已結束',
  timedOut: '回饋逾時',
  missed: '伺服器停機期間錯過，不補做',
  inputUnavailable: '輸入資料不可用',
  oscillation: '執行過於頻繁，已自動暫停',
  outOfRange: '超出設定的範圍',
  paused: '連動全部暫停',
  noRules: '沒有連動使用',
  notReleasable: '點位不能交還',
};

export function actionText(entry: OperationEntry) {
  switch (entry.action) {
    case 'control':
    case 'arming':
      return entry.valueText ?? String(entry.value ?? '');
    case 'log':
      return entry.detail ? `寫入紀錄：${entry.detail}` : '寫入紀錄';
    case 'rule':
      return '規則未執行';
    default: {
      const name = operationNames[entry.action] ?? '其他操作';
      return entry.detail ? `${name}：${entry.detail}` : name;
    }
  }
}

/** 未成功的原因與補充說明；紀錄文字與切換操作的變更內容已顯示在動作欄。 */
export function reasonText({ action, reason, detail }: OperationEntry) {
  const name = reason ? reasonNames[reason] : undefined;
  const note =
    action === 'log' || action in operationNames
      ? undefined
      : (detail ?? undefined);
  if (!name) return note;
  if (!note) return name;
  return note.startsWith(name) ? note : `${name}：${note}`;
}

export type RecordFilter = {
  readonly source?: OperationSource;
  readonly result?: OperationResult;
  /** 比對操作人、排程或規則名稱、對象 */
  readonly text?: string;
  /** YYYY-MM-DD，含當天 */
  readonly from?: string;
  readonly to?: string;
  readonly subsystem?: string;
  /** 設備識別碼 */
  readonly equipment?: string;
};

export const pageSize = 50;

/** 本地日期當天 00:00 起算第 days 天的 ISO 時間。 */
function dayStart(date: string, days = 0) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day + days).toISOString();
}

/** GET /api/operation-log 的查詢參數；時間為 [from, to)。 */
export function operationQuery(
  filter: RecordFilter,
  before: string | undefined,
) {
  const text = filter.text?.trim();
  return {
    ...(filter.source && { source: filter.source }),
    ...(filter.result && { result: filter.result }),
    ...(filter.subsystem && { subsystem: filter.subsystem }),
    ...(filter.equipment && { equipment: filter.equipment }),
    ...(text && { text }),
    ...(filter.from && { from: dayStart(filter.from) }),
    ...(filter.to && { to: dayStart(filter.to, 1) }),
    ...(before && { before }),
    limit: pageSize,
  };
}
