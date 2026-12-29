import { api, send, UnauthorizedError } from '@/shared/api';
import type { Grants } from '../model/grants';
import { roleLabel, type Session } from '../model/session';

type Client = typeof api;
const quiet = { redirectOnUnauthorized: false };

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};

/** 角色有「查看」授權的子系統代碼；完整權限（工程人員）回傳 null 代表不受限。 */
function viewable(capabilities: Record<string, unknown>): string[] | null {
  if (capabilities.fullAccess === true) return null;
  const list = Array.isArray(capabilities.subsystems)
    ? capabilities.subsystems
    : [];
  return list
    .map(record)
    .filter(
      (item) => Array.isArray(item.actions) && item.actions.includes('view'),
    )
    .map((item) => String(item.id));
}

/**
 * 未登入時的身分：符合免登入查看條件者為訪客，否則為 null。
 * 進入前請伺服器清掉瀏覽器中失效的登入 Cookie，否則之後的查詢不會視為訪客。
 */
async function visitorSession(client: Client): Promise<Session | null> {
  try {
    const access = record(await send(client.GET('/api/visitor-access'), quiet));
    const open = Array.isArray(access.subsystems)
      ? access.subsystems.map(String)
      : [];
    if (open.length === 0) return null;
    await send(client.POST('/api/visitor-sessions'), quiet);
    return {
      username: '訪客',
      roleId: null,
      roleLabel: '免登入查看',
      canControl: false,
      canEngineer: false,
      manageRoles: false,
      viewableSubsystems: open,
      viewOnly: false,
      expiresInSeconds: 0,
      passwordChangeRecommended: false,
      visitor: true,
    };
  } catch {
    // 無法確認條件時一律要求登入
    return null;
  }
}

/** 目前的身分；未登入時為訪客或 null（不導向登入頁，由呼叫端決定）。 */
export async function loadSession(
  client: Client = api,
): Promise<Session | null> {
  let permissions: Record<string, unknown>;
  let capabilities: Record<string, unknown>;
  try {
    const [first, second] = await Promise.all([
      send(client.GET('/api/sessions/current'), quiet),
      send(client.GET('/api/capabilities'), quiet),
    ]);
    permissions = record(first);
    capabilities = record(second);
  } catch (error) {
    if (error instanceof UnauthorizedError) return visitorSession(client);
    throw error;
  }

  const roleId =
    typeof capabilities.roleId === 'string' ? capabilities.roleId : null;
  return {
    username:
      typeof permissions.username === 'string' ? permissions.username : '',
    roleId,
    roleLabel: roleLabel(roleId),
    canControl: permissions.control === true,
    canEngineer: permissions.import === true,
    manageRoles: capabilities.manageRoles === true,
    viewableSubsystems: viewable(capabilities),
    passwordChangeRecommended: permissions.passwordChangeRecommended === true,
    viewOnly: permissions.viewOnly === true,
    expiresInSeconds: Number(permissions.expiresInSeconds) || 0,
  };
}

/** 以帳號密碼登入；帳密錯誤丟出 UnauthorizedError，不導向登入頁。 */
export async function signIn(
  username: string,
  password: string,
  client: Client = api,
) {
  await send(
    client.POST('/api/sessions', { body: { username, password } }),
    quiet,
  );
}

export async function signOut(client: Client = api) {
  await send(client.DELETE('/api/sessions/current'), quiet).catch(
    (error: unknown) => {
      // 工作階段已過期時視同已登出
      if (!(error instanceof UnauthorizedError)) throw error;
    },
  );
}

/** 更換初始管理員密碼；伺服器只接受主機本機的請求（其他來源為 403）。 */
export async function changeInitialPassword(
  currentPassword: string,
  newPassword: string,
  client: Client = api,
) {
  await send(
    client.PUT('/api/sessions/current/password', {
      body: { currentPassword, newPassword },
    }),
    quiet,
  );
}

/** 目前角色的授權明細。 */
export async function loadGrants(client: Client = api): Promise<Grants> {
  let body: Record<string, unknown>;
  try {
    body = record(await send(client.GET('/api/capabilities'), quiet));
  } catch (error) {
    // 訪客沒有任何授權；登入失效由其他查詢導向登入頁
    if (!(error instanceof UnauthorizedError)) throw error;
    body = {};
  }
  const grants = (value: unknown, key: string) =>
    (Array.isArray(value) ? value : []).map(record).map((item) => ({
      id: String(item[key]),
      actions: Array.isArray(item.actions) ? item.actions.map(String) : [],
    }));
  return {
    fullAccess: body.fullAccess === true,
    subsystems: grants(body.subsystems, 'id'),
    devices: grants(body.devices, 'equipmentId').map(({ id, actions }) => ({
      equipmentId: id,
      actions,
    })),
    switches: Array.isArray(body.switches) ? body.switches.map(String) : [],
  };
}
