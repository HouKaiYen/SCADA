import { dayStart } from '@/shared/lib';
import { sourceNames, type OperationSource } from './operation-log';

export type ConflictCommand = {
  /** ISO 時間 */
  readonly at: string;
  readonly source: OperationSource;
  /** 操作人、排程或規則名稱 */
  readonly name: string;
  /** 連動送出的時機：成立時或解除時 */
  readonly when: string | null;
  readonly value: number;
  readonly valueText: string | null;
};

/** 同一控制對象在短時間內先後兩次不同的控制。 */
export type ControlConflict = {
  readonly id: string;
  readonly target: string;
  readonly first: ConflictCommand;
  readonly second: ConflictCommand;
  /** 後一次之後沒有再被改掉 */
  readonly final: boolean;
};

export type ConflictFilter = {
  /** 相隔幾秒內算衝突 */
  readonly within: number;
  readonly subsystem?: string;
  readonly equipment?: string;
  /** 本地日期，例如 2026-12-26 */
  readonly from?: string;
  readonly to?: string;
};

export const withinOptions = [
  [60, '1 分鐘'],
  [600, '10 分鐘'],
  [3600, '1 小時'],
] as const;

export const conflictQuery = (
  { within, subsystem, equipment, from, to }: ConflictFilter,
  before?: string,
) => ({
  withinSeconds: within,
  ...(subsystem && { subsystem }),
  ...(equipment && { equipment }),
  ...(from && { from: dayStart(from) }),
  ...(to && { to: dayStart(to, 1) }),
  ...(before && { before }),
});

export const valueOf = ({ value, valueText }: ConflictCommand) =>
  valueText ?? String(value);

/** 兩次控制相隔的時間；不到 1 秒也算 1 秒。 */
export function gapText({ first, second }: ControlConflict) {
  const seconds = Math.max(
    1,
    Math.round((Date.parse(second.at) - Date.parse(first.at)) / 1000),
  );
  if (seconds < 60) return `${seconds} 秒`;
  const rest = seconds % 60;
  return `${Math.floor(seconds / 60)} 分鐘${rest ? ` ${rest} 秒` : ''}`;
}

/** 誰送出的控制，例如「連動「火警停空調」（成立時）」。 */
function sender({ source, name, when }: ConflictCommand) {
  if (source === 'manual') return `${name} 手動`;
  return `${sourceNames[source]}「${name}」${source === 'rule' && when ? `（${when}）` : ''}`;
}

/** 以一句話說明原因與最後結果。 */
export function conflictReason(conflict: ControlConflict) {
  const { first, second, final } = conflict;
  const result = final
    ? `目前以「${valueOf(second)}」為準`
    : '之後又有其他控制，已不是目前的結果';
  return `${sender(first)}設為「${valueOf(first)}」，${gapText(conflict)}後被${sender(second)}改為「${valueOf(second)}」；${result}。`;
}
