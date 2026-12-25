import { api, send } from '@/shared/api';
import {
  permissionActions,
  switchActions,
  type PermissionAction,
  type Role,
  type SwitchAction,
} from '../model/account-model';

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
  const data = await send(client.GET('/api/accounts'));
  return rows(data).map((item): ServerAccount => ({
    username: String(item.username),
    roleId: String(item.roleId),
    mustChange: item.mustChange === true,
  }));
}

/** 可指派的角色（代號與名稱）；權限矩陣仍在預覽，待伺服器授權模型改完再接。 */
export async function loadRoleOptions(client: Client = api) {
  const data = await send(client.GET('/api/roles'));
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
    client.POST('/api/accounts', {
      body: {
        username: input.username,
        password: input.password,
        role: input.roleId,
      },
    }),
  );
}

/** 重設其他帳號的密碼；該帳號下次登入須自行更換，既有工作階段失效。 */
export async function resetAccountPassword(
  username: string,
  password: string,
  client: Client = api,
) {
  await send(
    client.PUT('/api/accounts/{username}/password', {
      params: { path: { username } },
      body: { password },
    }),
  );
}

export async function assignAccountRole(
  username: string,
  roleId: string,
  client: Client = api,
) {
  await send(
    client.PUT('/api/accounts/{username}/role', {
      params: { path: { username } },
      body: { roleId },
    }),
  );
}

const names = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(String) : [];

/**
 * 角色與授權明細。工程人員固定全權（伺服器不存列），依傳入的子系統展開成全部動作，
 * 讓授權設定頁可以顯示為全開並鎖定。
 */
export async function loadRoles(
  subsystemIds: readonly string[],
  client: Client = api,
): Promise<Role[]> {
  const data = await send(client.GET('/api/roles'));
  const everyAction = permissionActions.map(({ key }) => key);
  const everySwitch = switchActions.map(({ key }) => key);
  return rows(data).map((item): Role => {
    const base = {
      id: String(item.id),
      name: String(item.name),
      builtIn: item.isBuiltIn === true,
    };
    if (item.fullAccess === true) {
      return {
        ...base,
        admin: true,
        grants: Object.fromEntries(subsystemIds.map((id) => [id, everyAction])),
        switches: everySwitch,
      };
    }
    return {
      ...base,
      admin: false,
      grants: Object.fromEntries(
        rows(item.subsystems).map((entry) => [
          String(entry.id),
          names(entry.actions) as PermissionAction[],
        ]),
      ),
      switches: names(item.switches) as SwitchAction[],
      devices: Object.fromEntries(
        rows(item.devices).map((entry) => [
          String(entry.equipmentId),
          names(entry.actions) as PermissionAction[],
        ]),
      ),
    };
  });
}

/** 建立或更新角色（整份取代）；沒有授權的子系統不送。 */
export async function saveRole(role: Role, client: Client = api) {
  await send(
    client.PUT('/api/roles/{id}', {
      params: { path: { id: role.id } },
      body: {
        name: role.name,
        subsystems: Object.entries(role.grants)
          .filter(([, actions]) => actions.length > 0)
          .map(([id, actions]) => ({ id, actions: [...actions] })),
        devices: Object.entries(role.devices ?? {}).map(
          ([equipmentId, actions]) => ({ equipmentId, actions: [...actions] }),
        ),
        switches: [...role.switches],
      },
    }),
  );
}

/** 刪除未使用的自訂角色；內建或仍有帳號使用為 ConflictError。 */
export async function deleteRole(id: string, client: Client = api) {
  await send(client.DELETE('/api/roles/{id}', { params: { path: { id } } }));
}
