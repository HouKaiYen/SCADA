/** 預覽中的帳號與角色；正式版由伺服器保存並逐次授權。 */

/** 每個子系統可個別授權的動作。 */
export const permissionActions = [
  { key: 'view', label: '查看圖控' },
  { key: 'scheduleTime', label: '調整排程時間' },
  { key: 'scheduleTargets', label: '增刪排程設備' },
  { key: 'schedulePublish', label: '排程發布' },
  { key: 'controlStart', label: '手動啟動' },
  { key: 'controlStop', label: '手動停止' },
  { key: 'controlSetpoint', label: '調整設定值' },
] as const;

export type PermissionAction = (typeof permissionActions)[number]['key'];

/** 可對單一設備設定例外的動作：排程與手動控制。查看以子系統為單位。 */
export const deviceActions: readonly PermissionAction[] = [
  'scheduleTime',
  'scheduleTargets',
  'schedulePublish',
  'controlStart',
  'controlStop',
  'controlSetpoint',
];

/** 不屬於特定子系統的開關權限。 */
export const switchActions = [
  { key: 'automationSwitch', label: '開關連動（含連動總開關）' },
  { key: 'loadSheddingSwitch', label: '開關需量卸載連動' },
] as const;

export type SwitchAction = (typeof switchActions)[number]['key'];

/** 子系統 id → 已授權的動作。未列出代表全部拒絕。 */
export type PermissionGrants = Readonly<
  Record<string, readonly PermissionAction[]>
>;

export type Role = {
  readonly id: string;
  readonly name: string;
  /** 內建角色不可刪除或更名；工程人員另外不可調整授權 */
  readonly builtIn: boolean;
  /** 可管理角色與帳號（至少保留一位）；同時固定擁有全部權限 */
  readonly admin: boolean;
  readonly grants: PermissionGrants;
  /** 全案場的開關權限（連動、需量卸載連動） */
  readonly switches: readonly SwitchAction[];
  /**
   * 單一設備的例外（設備 id → 該設備實際允許的排程與控制動作）。
   * 沒有例外的設備沿用所屬子系統的授權，包含之後新增的設備。
   */
  readonly devices?: Readonly<Record<string, readonly PermissionAction[]>>;
};

export type Account = {
  readonly id: string;
  readonly name: string;
  readonly roleId: string;
  /** 管理員重設密碼後為 true：該帳號下次登入須自行更換密碼。 */
  readonly mustChange?: boolean;
};

export type AccountState = {
  readonly roles: readonly Role[];
  readonly accounts: readonly Account[];
};

export type Result =
  | { readonly ok: true; readonly state: AccountState }
  | { readonly ok: false; readonly reason: string };

const all = permissionActions.map(({ key }) => key);

const fail = (reason: string): Result => ({ ok: false, reason });
const done = (state: AccountState): Result => ({ ok: true, state });

export function accountsOfRole(state: AccountState, roleId: string) {
  return state.accounts.filter((account) => account.roleId === roleId);
}

/**
 * 動作之間的依賴，畫面停用勾選與整理授權共用：
 * 沒有查看就沒有其他權限；增刪排程設備與發布都須先能調整排程時間。
 */
export function isActionLocked(
  action: PermissionAction,
  granted: readonly PermissionAction[],
  canView: boolean,
): boolean {
  if (action !== 'view' && !canView) return true;
  return (
    (action === 'scheduleTargets' || action === 'schedulePublish') &&
    !granted.includes('scheduleTime')
  );
}

export function normalizeActions(
  actions: readonly PermissionAction[],
): PermissionAction[] {
  const canView = actions.includes('view');
  return all.filter(
    (key) => actions.includes(key) && !isActionLocked(key, actions, canView),
  );
}

export function toggleGrant(
  state: AccountState,
  roleId: string,
  subsystemId: string,
  action: PermissionAction,
): Result {
  const role = state.roles.find(({ id }) => id === roleId);
  if (!role) return fail('找不到角色。');
  if (role.admin) return fail('工程人員固定擁有全部權限，不能調整。');
  const current = role.grants[subsystemId] ?? [];
  const next = current.includes(action)
    ? current.filter((key) => key !== action)
    : [...current, action];
  return done({
    ...state,
    roles: state.roles.map((item) =>
      item.id === roleId
        ? {
            ...item,
            grants: {
              ...item.grants,
              [subsystemId]: normalizeActions(next),
            },
          }
        : item,
    ),
  });
}

export function toggleSwitch(
  state: AccountState,
  roleId: string,
  action: SwitchAction,
): Result {
  const role = state.roles.find(({ id }) => id === roleId);
  if (!role) return fail('找不到角色。');
  if (role.admin) return fail('工程人員固定擁有全部權限，不能調整。');
  const next = role.switches.includes(action)
    ? role.switches.filter((key) => key !== action)
    : [...role.switches, action];
  return done({
    ...state,
    roles: state.roles.map((item) =>
      item.id === roleId ? { ...item, switches: next } : item,
    ),
  });
}

/** 整欄或整列一次設定：任一格未授權時全開，否則全關。 */
export function setGrants(
  state: AccountState,
  roleId: string,
  cells: readonly { subsystemId: string; action: PermissionAction }[],
): Result {
  const role = state.roles.find(({ id }) => id === roleId);
  if (!role) return fail('找不到角色。');
  if (role.admin) return fail('工程人員固定擁有全部權限，不能調整。');
  const has = (cell: { subsystemId: string; action: PermissionAction }) =>
    (role.grants[cell.subsystemId] ?? []).includes(cell.action);
  const enable = cells.some((cell) => !has(cell));
  const grants: Record<string, readonly PermissionAction[]> = {
    ...role.grants,
  };
  for (const { subsystemId, action } of cells) {
    const current = new Set(grants[subsystemId] ?? []);
    if (enable) current.add(action);
    else current.delete(action);
    grants[subsystemId] = normalizeActions([...current]);
  }
  return done({
    ...state,
    roles: state.roles.map((item) =>
      item.id === roleId ? { ...item, grants } : item,
    ),
  });
}

export function addRole(
  state: AccountState,
  name: string,
  copyFromId: string | undefined,
  id: string,
): Result {
  const text = name.trim();
  if (!text) return fail('請輸入角色名稱。');
  if (state.roles.some((role) => role.name === text))
    return fail('角色名稱已存在。');
  const source = state.roles.find((role) => role.id === copyFromId);
  return done({
    ...state,
    roles: [
      ...state.roles,
      {
        id,
        name: text,
        builtIn: false,
        admin: false,
        grants: source && !source.admin ? source.grants : {},
        switches: source && !source.admin ? source.switches : [],
        devices: source && !source.admin ? source.devices : undefined,
      },
    ],
  });
}

export function renameRole(
  state: AccountState,
  roleId: string,
  name: string,
): Result {
  const text = name.trim();
  const role = state.roles.find(({ id }) => id === roleId);
  if (!role) return fail('找不到角色。');
  if (role.builtIn) return fail('內建角色不能更名。');
  if (!text) return fail('請輸入角色名稱。');
  if (state.roles.some((item) => item.id !== roleId && item.name === text))
    return fail('角色名稱已存在。');
  return done({
    ...state,
    roles: state.roles.map((item) =>
      item.id === roleId ? { ...item, name: text } : item,
    ),
  });
}

export function removeRole(state: AccountState, roleId: string): Result {
  const role = state.roles.find(({ id }) => id === roleId);
  if (!role) return fail('找不到角色。');
  if (role.builtIn) return fail('內建角色不能刪除。');
  const used = accountsOfRole(state, roleId).length;
  if (used > 0) return fail(`仍有 ${used} 個帳號使用此角色，請先改指派。`);
  return done({
    ...state,
    roles: state.roles.filter(({ id }) => id !== roleId),
  });
}

/** 角色摘要：可查看、可排程、可控制、可設定的子系統數。 */
export function summarize(role: Role, subsystemIds: readonly string[]) {
  const count = (test: (actions: readonly PermissionAction[]) => boolean) =>
    subsystemIds.filter((id) => test(role.grants[id] ?? [])).length;
  return {
    view: count((a) => a.includes('view')),
    schedule: count((a) => a.includes('scheduleTime')),
    control: count(
      (a) =>
        a.includes('controlStart') ||
        a.includes('controlStop') ||
        a.includes('controlSetpoint'),
    ),
  };
}

/** 設備層級只套排程相依；查看權限看子系統，由 deviceActionsOf 判斷。 */
const normalizeDevice = (actions: readonly PermissionAction[]) =>
  deviceActions.filter(
    (key) => actions.includes(key) && !isActionLocked(key, actions, true),
  );

/** 設備實際允許的排程與控制動作：有例外用例外，否則沿用子系統；子系統沒有查看權時一律沒有。 */
export function deviceActionsOf(
  role: Role,
  subsystemId: string,
  equipmentId: string,
): PermissionAction[] {
  if (role.admin) return [...deviceActions];
  const subsystem = role.grants[subsystemId] ?? [];
  if (!subsystem.includes('view')) return [];
  const own = role.devices?.[equipmentId];
  return own
    ? normalizeDevice(own)
    : deviceActions.filter((key) => subsystem.includes(key));
}

export const hasDeviceException = (role: Role, equipmentId: string) =>
  role.devices?.[equipmentId] !== undefined;

/** 切換單一設備的動作；第一次調整時以子系統目前的授權為起點建立例外。 */
export function toggleDeviceGrant(
  state: AccountState,
  roleId: string,
  subsystemId: string,
  equipmentId: string,
  action: PermissionAction,
): Result {
  const role = state.roles.find(({ id }) => id === roleId);
  if (!role) return fail('找不到角色。');
  if (role.admin) return fail('工程人員固定擁有全部權限，不能調整。');
  if (!deviceActions.includes(action))
    return fail('只有排程與手動控制可以對單一設備設定例外。');
  if (!(role.grants[subsystemId] ?? []).includes('view'))
    return fail('請先授權查看這個子系統。');
  const current = deviceActionsOf(role, subsystemId, equipmentId);
  const next = normalizeDevice(
    current.includes(action)
      ? current.filter((key) => key !== action)
      : [...current, action],
  );
  return done({
    ...state,
    roles: state.roles.map((item) =>
      item.id === roleId
        ? { ...item, devices: { ...item.devices, [equipmentId]: next } }
        : item,
    ),
  });
}

/** 取消單一設備的例外，回到沿用子系統。 */
export function clearDeviceException(
  state: AccountState,
  roleId: string,
  equipmentId: string,
): Result {
  const role = state.roles.find(({ id }) => id === roleId);
  if (!role) return fail('找不到角色。');
  const devices = { ...role.devices };
  delete devices[equipmentId];
  return done({
    ...state,
    roles: state.roles.map((item) =>
      item.id === roleId ? { ...item, devices } : item,
    ),
  });
}

/** 兩份角色清單的差異：要儲存（新增或變更）的角色與要刪除的角色代號。 */
export function roleChanges(before: readonly Role[], after: readonly Role[]) {
  const was = new Map(before.map((role) => [role.id, JSON.stringify(role)]));
  return {
    save: after.filter((role) => was.get(role.id) !== JSON.stringify(role)),
    remove: before
      .filter(({ id }) => !after.some((role) => role.id === id))
      .map(({ id }) => id),
  };
}
