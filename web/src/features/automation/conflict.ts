/**
 * 控制衝突：手動、排程與連動對同一點位不設優先順序，依系統受理順序，最後一次為準。
 */

export type CommandSource = 'manual' | 'schedule' | 'rule';

export type ControlCommand = {
  readonly id: string;
  /** 受理時間（毫秒） */
  readonly at: number;
  /** 同一時間受理時的先後 */
  readonly order: number;
  readonly source: CommandSource;
  /** 操作人、排程名稱或規則名稱 */
  readonly actor: string;
  readonly value: number;
  /** 連動的成立時或解除時 */
  readonly note?: string;
};

export type ResolvedCommand = ControlCommand & {
  /** 覆蓋此指令的下一筆；目前值的那一筆為 undefined */
  readonly overriddenBy?: ControlCommand;
};

export const sourceNames: Record<CommandSource, string> = {
  manual: '手動',
  schedule: '排程',
  rule: '連動',
};

const byAcceptance = (a: ControlCommand, b: ControlCommand) =>
  a.at - b.at || a.order - b.order;

/** 依受理順序排列；每筆標示被哪一筆覆蓋，最後一筆為目前值。 */
export function resolveCommands(
  commands: readonly ControlCommand[],
): ResolvedCommand[] {
  const sorted = [...commands].sort(byAcceptance);
  return sorted.map((command, index) => ({
    ...command,
    overriddenBy: sorted[index + 1],
  }));
}

export const currentCommand = (commands: readonly ControlCommand[]) =>
  [...commands].sort(byAcceptance).at(-1);

/** 手動操作在多少秒內就被自動控制（排程或連動）覆蓋，用於提醒操作員。 */
export function quicklyOverridden(
  command: ResolvedCommand,
  withinSeconds: number,
): boolean {
  const next = command.overriddenBy;
  return (
    command.source === 'manual' &&
    next !== undefined &&
    next.source !== 'manual' &&
    next.value !== command.value &&
    (next.at - command.at) / 1000 <= withinSeconds
  );
}
