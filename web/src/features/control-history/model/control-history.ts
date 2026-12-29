/** 控制紀錄的顯示規則；資料由伺服器的控制稽核提供。 */

export type CommandSource = 'manual' | 'schedule' | 'rule' | 'loadShedding';

export const sourceNames: Record<CommandSource, string> = {
  manual: '手動',
  schedule: '排程',
  rule: '連動',
  loadShedding: '需量卸載',
};

export type ApiControlCommand = {
  readonly id: string;
  /** ISO 時間 */
  readonly at: string;
  /** manual、schedule、interlock、loadshedding */
  readonly source: string;
  readonly actor: string | null;
  /** 操作帳號、排程或連動規則名稱 */
  readonly name: string | null;
  readonly value: number;
  /** 交還設備自動控制；沒有值 */
  readonly released?: boolean;
};

export type ApiControlRecord = ApiControlCommand & {
  readonly outcome: string;
  readonly feedback: string | null;
  readonly reason: string | null;
  readonly overriddenBy: ApiControlCommand | null;
};

export type ControlCommandView = {
  readonly id: string;
  readonly at: number;
  readonly source: CommandSource;
  readonly actor: string;
  readonly value: number;
  readonly released?: true;
};

export type ControlRecordView = ControlCommandView & {
  readonly result: string;
  readonly overriddenBy?: ControlCommandView;
};

const reasons: Record<string, string> = {
  holiday: '假日例外',
  invalidTarget: '對象無效',
  outOfRange: '超出設定的範圍',
  paused: '連動全部暫停',
  noRules: '沒有連動使用',
  forbidden: '權限不足',
  superseded: '被後續指令覆蓋',
  writeFailed: '寫入失敗',
  trialEnded: '試用已結束',
};

/** 結果與原因，例如「未執行（假日例外）」。 */
export function resultText({
  outcome,
  feedback,
  reason,
}: Pick<ApiControlRecord, 'outcome' | 'feedback' | 'reason'>) {
  if (reason === 'timedOut' || feedback === 'timedOut') return '逾時';
  const why = reason && reasons[reason] ? `（${reasons[reason]}）` : '';
  if (outcome === 'written') return '成功';
  if (outcome === 'pending') return '處理中';
  return `${outcome === 'failed' ? '失敗' : '未執行'}${why}`;
}

const sources: Record<string, CommandSource> = {
  manual: 'manual',
  schedule: 'schedule',
  interlock: 'rule',
  loadshedding: 'loadShedding',
};

const toCommand = (command: ApiControlCommand): ControlCommandView => ({
  id: command.id,
  at: Date.parse(command.at),
  source: sources[command.source] ?? 'manual',
  actor: command.name ?? command.actor ?? '—',
  value: command.value,
  ...(command.released && { released: true as const }),
});

export const toRecord = (record: ApiControlRecord): ControlRecordView => ({
  ...toCommand(record),
  result: resultText(record),
  ...(record.overriddenBy && {
    overriddenBy: toCommand(record.overriddenBy),
  }),
});

/** 最近一次在 60 秒內被自動控制改成別的值的手動操作。 */
export const overriddenManual = (records: readonly ControlRecordView[]) =>
  records.find(
    ({ source, at, value, overriddenBy }) =>
      source === 'manual' &&
      !!overriddenBy &&
      overriddenBy.source !== 'manual' &&
      overriddenBy.value !== value &&
      overriddenBy.at - at <= 60_000,
  );
