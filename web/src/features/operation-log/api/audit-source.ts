import { api, send } from '@/shared/api';
import {
  auditQuery,
  categoryOf,
  loginAction,
  loginOperationOf,
  loginOperations,
  type AuditEntry,
  type AuditFilter,
  type LoginAction,
} from '../model/audit-records';

type Client = typeof api;

const text = (value: unknown) => (typeof value === 'string' ? value : null);

const toEntry = (item: Record<string, unknown>): AuditEntry => ({
  id: String(item.id),
  occurredAt: String(item.occurredAt),
  actor: String(item.actor),
  operation: String(item.operation),
  target: text(item.target),
  outcome: String(item.outcome),
  sourceIp: text(item.sourceIp),
  userAgent: text(item.userAgent),
});

/** 稽核紀錄（新的在前）；只有工程人員能讀，其他角色為 ForbiddenError。 */
async function loadAudit(filter: AuditFilter, client: Client) {
  const data: unknown = await send(
    client.GET('/api/audit', { params: { query: auditQuery(filter) } }),
  );
  return (Array.isArray(data) ? data : [])
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null,
    )
    .map(toEntry);
}

const newestFirst = (a: AuditEntry, b: AuditEntry) =>
  Date.parse(b.occurredAt) - Date.parse(a.occurredAt);

/** 登入類：伺服器一次只能依一個操作篩選，故逐一查詢登入相關操作再合併。 */
export async function loadLoginRecords(
  filter: Omit<AuditFilter, 'operation'>,
  action: LoginAction | undefined,
  client: Client = api,
) {
  const operations = action ? [loginOperationOf(action)] : loginOperations;
  const lists = await Promise.all(
    operations.map((operation) => loadAudit({ ...filter, operation }, client)),
  );
  return lists
    .flat()
    .filter((entry) => !action || loginAction(entry) === action)
    .sort(newestFirst);
}

/** 設定變更類：登入類與控制命令（屬操作類）不列入。 */
export async function loadConfigRecords(
  filter: AuditFilter,
  client: Client = api,
) {
  const entries = await loadAudit(filter, client);
  return entries.filter((entry) => categoryOf(entry.operation) === 'config');
}
