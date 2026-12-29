import { describe, expect, it } from 'vitest';
import {
  addRole,
  clearDeviceException,
  deviceActionsOf,
  hasDeviceException,
  isActionLocked,
  normalizeActions,
  removeRole,
  renameRole,
  roleChanges,
  setGrants,
  summarize,
  toggleDeviceGrant,
  toggleGrant,
  toggleSwitch,
  type AccountState,
  type PermissionAction,
  type Result,
  permissionActions,
  switchActions,
} from './account-model';

const all = permissionActions.map(({ key }) => key);
const allSwitches = switchActions.map(({ key }) => key);

/** 四個內建角色各一個帳號。 */
function seedState(subsystemIds: readonly string[]): AccountState {
  const every = (actions: readonly PermissionAction[]) =>
    Object.fromEntries(subsystemIds.map((id) => [id, actions]));
  return {
    roles: [
      {
        id: 'engineer',
        name: '工程人員',
        builtIn: true,
        admin: true,
        grants: every(all),
        switches: allSwitches,
      },
      {
        id: 'manager',
        name: '管理員',
        builtIn: true,
        admin: false,
        // 可調排程時間、發布並控制全部；不可增刪排程設備
        grants: every([
          'view',
          'scheduleTime',
          'schedulePublish',
          'controlStart',
          'controlStop',
          'controlSetpoint',
        ]),
        switches: allSwitches,
      },
      {
        id: 'operator',
        name: '操作員',
        builtIn: true,
        admin: false,
        // 查看並手動控制全部設備；不能改排程，也不能開關連動與需量卸載
        grants: every([
          'view',
          'controlStart',
          'controlStop',
          'controlSetpoint',
        ]),
        switches: [],
      },
      {
        id: 'viewer',
        name: '唯讀',
        builtIn: true,
        admin: false,
        grants: every(['view']),
        switches: [],
      },
    ],
    accounts: [
      { id: 'a1', name: 'engineer', roleId: 'engineer' },
      { id: 'a2', name: 'manager', roleId: 'manager' },
      { id: 'a3', name: 'duty', roleId: 'operator' },
      { id: 'a4', name: 'guest', roleId: 'viewer' },
    ],
  };
}

const ids = ['hvac', 'power', 'lighting'];
const seed = () => seedState(ids);
const okState = (result: Result) => {
  if (!result.ok) throw new Error(result.reason);
  return result.state;
};
const grantsOf = (state: ReturnType<typeof seed>, roleId: string) =>
  state.roles.find(({ id }) => id === roleId)?.grants;

describe('預設角色', () => {
  it('預設帳號為工程人員，四種內建角色各有帳號', () => {
    const state = seed();
    expect(state.accounts[0]).toMatchObject({ roleId: 'engineer' });
    expect(state.roles.map(({ id }) => id)).toEqual([
      'engineer',
      'manager',
      'operator',
      'viewer',
    ]);
    expect(new Set(state.accounts.map(({ roleId }) => roleId)).size).toBe(4);
  });

  it('操作員可查看與全部手動控制，不能排程，也沒有連動與需量卸載開關', () => {
    const operator = seed().roles.find(({ id }) => id === 'operator')!;
    expect(operator.grants.hvac).toEqual([
      'view',
      'controlStart',
      'controlStop',
      'controlSetpoint',
    ]);
    expect(operator.switches).toEqual([]);
  });

  it('工程人員什麼都能設定', () => {
    const role = seed().roles[0];
    expect(summarize(role, ids)).toEqual({
      view: 3,
      schedule: 3,
      control: 3,
    });
    expect(role.grants.hvac).toContain('scheduleTargets');
  });

  it('管理員可調排程時間並控制全部，但不能增刪排程設備', () => {
    const grants = grantsOf(seed(), 'manager')?.hvac ?? [];
    expect(grants).toEqual(
      expect.arrayContaining([
        'view',
        'scheduleTime',
        'schedulePublish',
        'controlStart',
        'controlStop',
        'controlSetpoint',
      ]),
    );
    expect(grants).not.toContain('scheduleTargets');
  });

  it('管理員可開關連動與需量卸載連動，操作員與唯讀不行', () => {
    const roles = seed().roles;
    const switchesOf = (id: string) =>
      roles.find((role) => role.id === id)?.switches;
    expect(switchesOf('manager')).toEqual(
      expect.arrayContaining(['automationSwitch', 'loadSheddingSwitch']),
    );
    expect(switchesOf('operator')).toEqual([]);
    expect(switchesOf('viewer')).toEqual([]);
  });

  it('兩個開關可個別授權，工程人員不能調整，複製角色時一併帶入', () => {
    let state = okState(toggleSwitch(seed(), 'manager', 'loadSheddingSwitch'));
    expect(state.roles[1].switches).toEqual(['automationSwitch']);
    expect(toggleSwitch(state, 'engineer', 'automationSwitch').ok).toBe(false);
    state = okState(addRole(state, '夜班', 'manager', 'r9'));
    expect(state.roles.at(-1)?.switches).toEqual(['automationSwitch']);
  });

  it('唯讀只能查看', () => {
    expect(grantsOf(seed(), 'viewer')?.hvac).toEqual(['view']);
  });
});

describe('授權相依', () => {
  it('沒有查看權限時，其他動作一併失效', () => {
    expect(normalizeActions(['controlStart', 'scheduleTime'])).toEqual([]);
  });

  it('沒有調整排程時間時，不能保留增刪排程設備與發布', () => {
    expect(
      normalizeActions(['view', 'scheduleTargets', 'schedulePublish']),
    ).toEqual(['view']);
  });

  it('取消查看會清掉該子系統的全部授權', () => {
    const state = okState(toggleGrant(seed(), 'manager', 'hvac', 'view'));
    expect(grantsOf(state, 'manager')?.hvac).toEqual([]);
  });

  it('可啟動但不可停止：兩個動作各自授權', () => {
    let state = okState(toggleGrant(seed(), 'manager', 'hvac', 'controlStop'));
    expect(grantsOf(state, 'manager')?.hvac).not.toContain('controlStop');
    expect(grantsOf(state, 'manager')?.hvac).toContain('controlStart');
    state = okState(toggleGrant(state, 'manager', 'hvac', 'controlStop'));
    expect(grantsOf(state, 'manager')?.hvac).toContain('controlStop');
  });
});

describe('角色', () => {
  it('工程人員的授權不能調整', () => {
    expect(toggleGrant(seed(), 'engineer', 'hvac', 'view').ok).toBe(false);
  });

  it('整欄設定：有任何一格未授權時全開，全開時再按則全關', () => {
    const cells = ids.map((subsystemId) => ({
      subsystemId,
      action: 'controlSetpoint' as const,
    }));
    const granted = (state: ReturnType<typeof seed>) =>
      ids.filter((id) =>
        state.roles[1].grants[id]?.includes('controlSetpoint'),
      );
    let state = okState(setGrants(seed(), 'manager', cells));
    expect(granted(state)).toEqual([]);
    state = okState(setGrants(state, 'manager', cells));
    expect(granted(state)).toEqual(ids);
  });

  it('新增角色可複製既有授權，名稱不可重複', () => {
    const state = okState(addRole(seed(), '夜班', 'manager', 'r9'));
    expect(state.roles.at(-1)?.grants).toEqual(state.roles[1].grants);
    expect(addRole(state, '夜班', undefined, 'r10').ok).toBe(false);
    expect(addRole(state, '  ', undefined, 'r10').ok).toBe(false);
  });

  it('內建角色不能更名或刪除，仍有帳號使用的角色不能刪除', () => {
    expect(renameRole(seed(), 'manager', '值班').ok).toBe(false);
    expect(removeRole(seed(), 'viewer').ok).toBe(false);
    const state = okState(addRole(seed(), '夜班', undefined, 'r9'));
    const used = {
      ...state,
      accounts: [
        ...state.accounts,
        { id: 'a9', name: 'night-1', roleId: 'r9' },
      ],
    };
    expect(removeRole(used, 'r9').ok).toBe(false);
    expect(removeRole(state, 'r9').ok).toBe(true);
  });
});

describe('單一設備例外', () => {
  const manager = (state: ReturnType<typeof seed>) =>
    state.roles.find(({ id }) => id === 'manager')!;

  it('沒有例外時沿用子系統，含之後新增的設備', () => {
    expect(deviceActionsOf(manager(seed()), 'hvac', '任何新設備')).toEqual([
      'scheduleTime',
      'schedulePublish',
      'controlStart',
      'controlStop',
      'controlSetpoint',
    ]);
  });

  it('排除單一設備的手動停止，其他設備不受影響', () => {
    const state = okState(
      toggleDeviceGrant(seed(), 'manager', 'hvac', 'chiller', 'controlStop'),
    );
    expect(deviceActionsOf(manager(state), 'hvac', 'chiller')).not.toContain(
      'controlStop',
    );
    expect(deviceActionsOf(manager(state), 'hvac', 'ahu')).toContain(
      'controlStop',
    );
    expect(hasDeviceException(manager(state), 'chiller')).toBe(true);
  });

  it('取消例外後回到沿用子系統', () => {
    let state = okState(
      toggleDeviceGrant(seed(), 'manager', 'hvac', 'chiller', 'controlStop'),
    );
    state = okState(clearDeviceException(state, 'manager', 'chiller'));
    expect(hasDeviceException(manager(state), 'chiller')).toBe(false);
    expect(deviceActionsOf(manager(state), 'hvac', 'chiller')).toContain(
      'controlStop',
    );
  });

  it('取消調整排程時間時，增刪排程設備與發布一併取消', () => {
    const state = okState(
      toggleDeviceGrant(seed(), 'manager', 'hvac', 'chiller', 'scheduleTime'),
    );
    const actions = deviceActionsOf(manager(state), 'hvac', 'chiller');
    expect(actions).not.toContain('scheduleTime');
    expect(actions).not.toContain('schedulePublish');
  });

  it('子系統沒有查看權時，設備沒有任何權限且不能設定例外', () => {
    let state = okState(
      toggleDeviceGrant(seed(), 'manager', 'hvac', 'chiller', 'controlStop'),
    );
    state = okState(toggleGrant(state, 'manager', 'hvac', 'view'));
    expect(deviceActionsOf(manager(state), 'hvac', 'chiller')).toEqual([]);
    expect(
      toggleDeviceGrant(state, 'manager', 'hvac', 'chiller', 'controlStop').ok,
    ).toBe(false);
  });

  it('查看與設定不能對單一設備設定例外，工程人員不能調整', () => {
    expect(
      toggleDeviceGrant(seed(), 'manager', 'hvac', 'chiller', 'view').ok,
    ).toBe(false);
    expect(
      toggleDeviceGrant(seed(), 'engineer', 'hvac', 'chiller', 'controlStop')
        .ok,
    ).toBe(false);
  });

  it('複製角色時一併帶入設備例外', () => {
    let state = okState(
      toggleDeviceGrant(seed(), 'manager', 'hvac', 'chiller', 'controlStop'),
    );
    state = okState(addRole(state, '夜班', 'manager', 'r9'));
    expect(hasDeviceException(state.roles.at(-1)!, 'chiller')).toBe(true);
  });
});

describe('roleChanges', () => {
  it('只列出新增、變更與刪除的角色', () => {
    const state = seedState(['hvac']);
    const added = addRole(state, '夜班', 'viewer', 'night');
    if (!added.ok) throw new Error(added.reason);
    expect(roleChanges(state.roles, added.state.roles)).toEqual({
      save: [added.state.roles.find(({ id }) => id === 'night')],
      remove: [],
    });

    const toggled = toggleGrant(added.state, 'night', 'hvac', 'controlStart');
    if (!toggled.ok) throw new Error(toggled.reason);
    expect(
      roleChanges(added.state.roles, toggled.state.roles).save.map(
        ({ id }) => id,
      ),
    ).toEqual(['night']);

    const removed = removeRole(toggled.state, 'night');
    if (!removed.ok) throw new Error(removed.reason);
    expect(roleChanges(toggled.state.roles, removed.state.roles)).toEqual({
      save: [],
      remove: ['night'],
    });
    expect(roleChanges(state.roles, state.roles)).toEqual({
      save: [],
      remove: [],
    });
  });
});

describe('isActionLocked', () => {
  it('沒有查看權限時只有查看可勾選', () => {
    expect(isActionLocked('view', [], false)).toBe(false);
    expect(isActionLocked('controlStart', [], false)).toBe(true);
    expect(isActionLocked('scheduleTime', [], false)).toBe(true);
  });

  it('增刪排程設備與發布須先能調整排程時間', () => {
    expect(isActionLocked('scheduleTargets', ['view'], true)).toBe(true);
    expect(isActionLocked('schedulePublish', ['view'], true)).toBe(true);
    expect(
      isActionLocked('schedulePublish', ['view', 'scheduleTime'], true),
    ).toBe(false);
  });
});
