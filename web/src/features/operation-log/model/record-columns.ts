import { timeValue, type ExportColumn } from '@/features/record-export';
import {
  actorText,
  browserName,
  loginAction,
  operationName,
  resultOf,
  type AuditEntry,
} from './audit-records';
import {
  conflictReason,
  type ConflictCommand,
  type ControlConflict,
} from './control-conflicts';
import {
  actionText,
  reasonText,
  resultNames,
  sourceNames,
  type OperationEntry,
} from './operation-log';

export const operationColumns: readonly ExportColumn<OperationEntry>[] = [
  { name: '時間', value: (entry) => timeValue(entry.at) },
  { name: '來源', value: (entry) => sourceNames[entry.source] },
  { name: '操作人／名稱', value: (entry) => entry.actor },
  { name: '對象', value: (entry) => entry.target },
  {
    name: '動作',
    // 控制的數字值保留數字型別，試算表可直接計算
    value: (entry) =>
      (entry.action === 'control' || entry.action === 'arming') &&
      entry.valueText === null &&
      entry.value !== null
        ? entry.value
        : actionText(entry),
  },
  { name: '結果', value: (entry) => resultNames[entry.result] },
  { name: '原定時間', value: (entry) => timeValue(entry.scheduledAt) },
  { name: '原因', value: reasonText },
];

const commandColumns = (
  order: string,
  pick: (conflict: ControlConflict) => ConflictCommand,
): ExportColumn<ControlConflict>[] => [
  { name: `${order}時間`, value: (item) => timeValue(pick(item).at) },
  { name: `${order}來源`, value: (item) => sourceNames[pick(item).source] },
  { name: `${order}名稱`, value: (item) => pick(item).name },
  {
    name: `${order}設定值`,
    value: (item) => pick(item).valueText ?? pick(item).value,
  },
];

export const conflictColumns: readonly ExportColumn<ControlConflict>[] = [
  { name: '對象', value: (item) => item.target },
  ...commandColumns('第一次', (item) => item.first),
  ...commandColumns('第二次', (item) => item.second),
  { name: '原因與結果', value: conflictReason },
];

export const dash = (value: string | null) => value ?? '—';

const auditTime: ExportColumn<AuditEntry> = {
  name: '時間',
  value: (entry) => timeValue(entry.occurredAt),
};
const auditActor: ExportColumn<AuditEntry> = {
  name: '帳號',
  value: (entry) => actorText(entry.actor),
};
const sourceIp: ExportColumn<AuditEntry> = {
  name: '來源 IP',
  value: (entry) => dash(entry.sourceIp),
};
const result: ExportColumn<AuditEntry> = { name: '結果', value: resultOf };

export const loginColumns: readonly ExportColumn<AuditEntry>[] = [
  auditTime,
  auditActor,
  { name: '動作', value: loginAction },
  sourceIp,
  { name: '瀏覽器', value: (entry) => browserName(entry.userAgent) },
  result,
];

export const targetText = (entry: AuditEntry) =>
  dash(entry.targetName ?? entry.target);

export const configColumns: readonly ExportColumn<AuditEntry>[] = [
  auditTime,
  auditActor,
  { name: '操作', value: (entry) => operationName(entry.operation) },
  { name: '對象', value: targetText },
  sourceIp,
  result,
];
