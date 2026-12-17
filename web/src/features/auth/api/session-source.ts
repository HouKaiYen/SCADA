import { api, send, UnauthorizedError } from '@/shared/api';
import { roleLabel, type Session } from '../model/session';

type Client = typeof api;
const quiet = { redirectOnUnauthorized: false };

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};

/** 目前的身分；未登入時為 null（不導向登入頁，由呼叫端決定）。 */
export async function loadSession(
  client: Client = api,
): Promise<Session | null> {
  let permissions: Record<string, unknown>;
  let capabilities: Record<string, unknown>;
  try {
    const [first, second] = await Promise.all([
      send(client.GET('/api/auth/permissions'), quiet),
      send(client.GET('/api/auth/capabilities'), quiet),
    ]);
    permissions = record(first);
    capabilities = record(second);
  } catch (error) {
    if (error instanceof UnauthorizedError) return null;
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
    passwordChangeRecommended: permissions.passwordChangeRecommended === true,
  };
}

/** 以帳號密碼登入；帳密錯誤丟出 UnauthorizedError，不導向登入頁。 */
export async function signIn(
  username: string,
  password: string,
  client: Client = api,
) {
  await send(
    client.POST('/api/auth/login', { body: { username, password } }),
    quiet,
  );
}

export async function signOut(client: Client = api) {
  await send(client.POST('/api/auth/logout'), quiet).catch((error: unknown) => {
    // 工作階段已過期時視同已登出
    if (!(error instanceof UnauthorizedError)) throw error;
  });
}

/** 更換初始管理員密碼；伺服器只接受主機本機的請求（其他來源為 403）。 */
export async function changeInitialPassword(
  currentPassword: string,
  newPassword: string,
  client: Client = api,
) {
  await send(
    client.POST('/api/auth/initial-password', {
      body: { currentPassword, newPassword },
    }),
    quiet,
  );
}
