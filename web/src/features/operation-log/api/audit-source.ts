import {
  addMicrosecond,
  collectRecords,
  exportRange,
  type ExportContext,
} from '@/features/record-export';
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

async function requestAudit(
  query: ReturnType<typeof auditQuery>,
  client: Client,
  signal?: AbortSignal,
) {
  const data: unknown = await send(
    client.GET('/api/audit', { params: { query }, signal }),
  );
  return (Array.isArray(data) ? data : [])
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null,
    )
    .map(toEntry);
}

/** 稽核紀錄（新的在前）；只有工程人員能讀，其他角色為 ForbiddenError。 */
async function loadAudit(
  filter: AuditFilter,
  client: Client,
): Promise<AuditPage> {
  const entries = await requestAudit(auditQuery(filter), client);
  return { entries, truncated: entries.length >= auditLimit };
}

/**
 * 匯出用：稽核查詢沒有游標，以上一批最舊的時間接續往前讀；
 * 同一時刻超過一批而無法前進時整個失敗，不漏資料。
 */
async function loadAllAudit(
  filter: AuditFilter,
  { at, signal, onProgress }: ExportContext,
  keep: (entry: AuditEntry) => boolean = () => true,
  client: Client = api,
) {
  const query = auditQuery(filter);
  const range = exportRange(at, query.from, query.to);
  if (range.empty) return [];
  return collectRecords<AuditEntry, string>({
    load: async (to = range.to) => {
      const entries = await requestAudit({ ...query, to }, client, signal);
      return {
        items: entries.filter(keep),
        next:
          entries.length < auditLimit
            ? null
            : addMicrosecond(entries.at(-1)!.occurredAt),
      };
    },
    key: (entry) => entry.id,
    signal,
    onProgress,
  });
}

export function loadAllLoginRecords(
  filter: Omit<AuditFilter, 'operation' | 'category'>,
  action: LoginAction | undefined,
  context: ExportContext,
) {
  return loadAllAudit(
    loginFilter(filter, action),
    context,
    (entry) => !action || loginAction(entry) === action,
  );
}

export function loadAllConfigRecords(
  filter: Omit<AuditFilter, 'category'>,
  context: ExportContext,
) {
  return loadAllAudit({ ...filter, category: 'config' }, context);
}

const loginFilter = (
  filter: Omit<AuditFilter, 'operation' | 'category'>,
  action: LoginAction | undefined,
): AuditFilter => ({
  ...filter,
  category: 'session',
  ...(action && { operation: loginOperationOf(action) }),
});

/** 登入類：由伺服器依分類篩出登入相關操作，一次查詢；成功或失敗等動作再於本機區分。 */
export async function loadLoginRecords(
  filter: Omit<AuditFilter, 'operation' | 'category'>,
  action: LoginAction | undefined,
  client: Client = api,
): Promise<AuditPage> {
  const page = await loadAudit(loginFilter(filter, action), client);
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

/** 系統設定頁的最近操作：最近 10 筆主機、試用與授權操作。 */
export const loadSystemOperations = (client: Client = api) =>
  requestAudit({ ...auditQuery({ category: 'system' }), limit: 10 }, client);
