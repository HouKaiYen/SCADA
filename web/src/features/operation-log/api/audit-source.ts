import { api, send } from '@/shared/api';
import {
  auditQuery,
  auditLimit,
  loginAction,
  loginOperationOf,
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
  targetName: text(item.targetName),
  outcome: String(item.outcome),
  sourceIp: text(item.sourceIp),
  userAgent: text(item.userAgent),
});

/** 一次查詢的結果；truncated 表示取回筆數已達上限，更舊的紀錄沒有列出。 */
export type AuditPage = {
  readonly entries: AuditEntry[];
  readonly truncated: boolean;
};

/** 稽核紀錄（新的在前）；只有工程人員能讀，其他角色為 ForbiddenError。 */
async function loadAudit(
  filter: AuditFilter,
  client: Client,
): Promise<AuditPage> {
  const data: unknown = await send(
    client.GET('/api/audit', { params: { query: auditQuery(filter) } }),
  );
  const items = (Array.isArray(data) ? data : []).filter(
    (item): item is Record<string, unknown> =>
      typeof item === 'object' && item !== null,
  );
  return { entries: items.map(toEntry), truncated: items.length >= auditLimit };
}

/** 登入類：由伺服器依分類篩出登入相關操作，一次查詢；成功或失敗等動作再於本機區分。 */
export async function loadLoginRecords(
  filter: Omit<AuditFilter, 'operation' | 'category'>,
  action: LoginAction | undefined,
  client: Client = api,
): Promise<AuditPage> {
  const page = await loadAudit(
    {
      ...filter,
      category: 'session',
      ...(action && { operation: loginOperationOf(action) }),
    },
    client,
  );
  return {
    ...page,
    entries: page.entries.filter(
      (entry) => !action || loginAction(entry) === action,
    ),
  };
}

/** 設定變更類：伺服器端已排除登入類與控制命令（屬操作類）。 */
export function loadConfigRecords(
  filter: Omit<AuditFilter, 'category'>,
  client: Client = api,
): Promise<AuditPage> {
  return loadAudit({ ...filter, category: 'config' }, client);
}
