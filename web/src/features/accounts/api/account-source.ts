import { api, send } from '@/shared/api';

type Client = typeof api;

export type ServerAccount = {
  readonly username: string;
  readonly roleId: string;
  readonly mustChange: boolean;
};

export type RoleOption = {
  readonly id: string;
  readonly name: string;
  readonly builtIn: boolean;
};

const rows = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          typeof item === 'object' && item !== null,
      )
    : [];

/** 本機帳號清單；只有工程人員能讀，其他角色為 ForbiddenError。 */
export async function loadAccounts(client: Client = api) {
  const data = await send(client.GET('/api/auth/accounts'));
  return rows(data).map((item): ServerAccount => ({
    username: String(item.username),
    roleId: String(item.roleId),
    mustChange: item.mustChange === true,
  }));
}

/** 可指派的角色（代號與名稱）；權限矩陣仍在預覽，待伺服器授權模型改完再接。 */
export async function loadRoleOptions(client: Client = api) {
  const data = await send(client.GET('/api/auth/roles'));
  return rows(data).map((item): RoleOption => ({
    id: String(item.id),
    name: String(item.name),
    builtIn: item.isBuiltIn === true,
  }));
}

export async function createAccount(
  input: {
    readonly username: string;
    readonly password: string;
    readonly roleId: string;
  },
  client: Client = api,
) {
  await send(
    client.POST('/api/auth/accounts', {
      body: {
        username: input.username,
        password: input.password,
        role: input.roleId,
      },
    }),
  );
}

export async function assignAccountRole(
  username: string,
  roleId: string,
  client: Client = api,
) {
  await send(
    client.PUT('/api/auth/accounts/{username}/role', {
      params: { path: { username } },
      body: { roleId },
    }),
  );
}
