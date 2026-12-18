import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { loadEquipmentData } from '@/features/equipment';
import {
  accountsOfRole,
  addRole,
  clearDeviceException,
  deviceActions,
  deviceActionsOf,
  hasDeviceException,
  permissionActions,
  removeRole,
  renameRole,
  roleChanges,
  setGrants,
  switchActions,
  summarize,
  toggleDeviceGrant,
  toggleGrant,
  toggleSwitch,
  type AccountState,
  type PermissionAction,
  type Result,
} from '../model/account-model';
import {
  createAccountId,
  subsystemIds,
  subsystemName,
} from '../api/account-store';
import { accountsQuery, rolesQuery } from '../api/account-queries';
import { deleteRole, saveRole } from '../api/account-source';
import { ServerAccountSection } from './ServerAccountSection';
import './accounts.css';

export function AccountsPage() {
  const client = useQueryClient();
  const roles = useQuery(rolesQuery);
  const accounts = useQuery(accountsQuery);
  const [roleId, setRoleId] = useState('administrator');
  const [message, setMessage] = useState('');

  const persist = useMutation({
    mutationFn: async (changes: ReturnType<typeof roleChanges>) => {
      for (const role of changes.save) await saveRole(role);
      for (const id of changes.remove) await deleteRole(id);
    },
    onError: (error) => setMessage(error.message),
    // 不論成功或失敗都以伺服器為準重新讀取，被拒絕的修改會回復原狀
    onSettled: () => client.invalidateQueries({ queryKey: ['accounts'] }),
  });

  if (!roles.data || !accounts.data) {
    return (
      <div className="accounts">
        <p role={roles.error || accounts.error ? 'alert' : 'status'}>
          {roles.error?.message ?? accounts.error?.message ?? '讀取中…'}
        </p>
      </div>
    );
  }

  const state: AccountState = {
    roles: roles.data,
    accounts: accounts.data.map((account) => ({
      id: account.username,
      name: account.username,
      roleId: account.roleId,
      mustChange: account.mustChange,
    })),
  };

  // 先通過本機規則檢查再送伺服器；畫面立即更新，伺服器拒絕時重新讀取回復
  const apply = (result: Result) => {
    if (!result.ok) {
      setMessage(result.reason);
      return false;
    }
    setMessage('');
    client.setQueryData(rolesQuery.queryKey, [...result.state.roles]);
    persist.mutate(roleChanges(state.roles, result.state.roles));
    return true;
  };

  const role = state.roles.find(({ id }) => id === roleId) ?? state.roles[0];

  return (
    <div className="accounts">
      <div className="accounts__bar">
        <p>角色、授權與帳號都由伺服器保存，修改後立即生效。</p>
      </div>
      {message && (
        <p className="accounts__alert" role="alert">
          {message}
        </p>
      )}
      <div className="accounts__layout">
        <RolePanel
          state={state}
          role={role}
          onSelect={setRoleId}
          apply={apply}
        />
        <GrantMatrix state={state} roleId={role.id} apply={apply} />
      </div>
      <ServerAccountSection />
    </div>
  );
}

function RolePanel({
  state,
  role,
  onSelect,
  apply,
}: {
  state: AccountState;
  role: AccountState['roles'][number];
  onSelect: (id: string) => void;
  apply: (result: Result) => boolean;
}) {
  const [name, setName] = useState('');
  const [rename, setRename] = useState(role.name);
  const [renamedFor, setRenamedFor] = useState(role.id);
  if (renamedFor !== role.id) {
    setRenamedFor(role.id);
    setRename(role.name);
  }

  return (
    <section className="panel accounts__roles" aria-label="角色">
      <h2>角色</h2>
      <ul>
        {state.roles.map((item) => {
          const total = summarize(item, subsystemIds);
          return (
            <li key={item.id}>
              <button
                aria-current={item.id === role.id ? 'true' : undefined}
                onClick={() => onSelect(item.id)}
              >
                <strong>{item.name}</strong>
                {item.builtIn && <span className="accounts__tag">內建</span>}
                <small>
                  {accountsOfRole(state, item.id).length} 帳號 · 查看{' '}
                  {total.view} · 排程 {total.schedule} · 控制 {total.control} ·
                  設定 {total.configure}
                </small>
              </button>
            </li>
          );
        })}
      </ul>
      <form
        className="accounts__inline"
        onSubmit={(event) => {
          event.preventDefault();
          const id = createAccountId();
          if (apply(addRole(state, name, role.id, id))) {
            setName('');
            onSelect(id);
          }
        }}
      >
        <input
          aria-label="新角色名稱"
          placeholder="新角色名稱"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button>複製「{role.name}」新增</button>
      </form>
      {!role.builtIn && (
        <div className="accounts__inline">
          <input
            aria-label="角色名稱"
            value={rename}
            onChange={(event) => setRename(event.target.value)}
          />
          <button onClick={() => apply(renameRole(state, role.id, rename))}>
            更名
          </button>
          <button
            className="danger"
            onClick={() => {
              if (apply(removeRole(state, role.id))) onSelect('administrator');
            }}
          >
            刪除
          </button>
        </div>
      )}
    </section>
  );
}

function GrantMatrix({
  state,
  roleId,
  apply,
}: {
  state: AccountState;
  roleId: string;
  apply: (result: Result) => boolean;
}) {
  const [equipment] = useState(() => loadEquipmentData().equipment);
  // 展開的子系統：列出該子系統的設備，可對單一設備設定例外
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const role = state.roles.find(({ id }) => id === roleId);
  if (!role) return null;
  const locked = role.admin;
  const devicesOf = (id: string) =>
    equipment.filter(({ subsystemId }) => subsystemId === id);
  const has = (id: string, action: PermissionAction) =>
    (role.grants[id] ?? []).includes(action);
  // 沒有查看權限時，其他動作不可勾選
  const disabled = (id: string, action: PermissionAction) =>
    locked ||
    (action !== 'view' && !has(id, 'view')) ||
    ((action === 'scheduleTargets' || action === 'schedulePublish') &&
      !has(id, 'scheduleTime'));

  return (
    <section className="panel accounts__matrix" aria-label="授權設定">
      <h2>「{role.name}」的授權</h2>
      {locked && (
        <p className="accounts__note">工程人員固定擁有全部權限，不能調整。</p>
      )}
      <fieldset className="accounts__switches">
        <legend>全案場開關</legend>
        {switchActions.map(({ key, label }) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={locked || role.switches.includes(key)}
              disabled={locked}
              onChange={() => apply(toggleSwitch(state, role.id, key))}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <table className="accounts__table">
        <thead>
          <tr>
            <th scope="col">子系統</th>
            {permissionActions.map(({ key, label }) => (
              <th scope="col" key={key}>
                <button
                  disabled={locked}
                  title={`整欄切換「${label}」`}
                  onClick={() =>
                    apply(
                      setGrants(
                        state,
                        role.id,
                        subsystemIds
                          .filter((id) => !disabled(id, key))
                          .map((id) => ({ subsystemId: id, action: key })),
                      ),
                    )
                  }
                >
                  {label}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {subsystemIds.map((id) => {
            const devices = devicesOf(id);
            const expanded = open.has(id);
            const exceptions = devices.filter((item) =>
              hasDeviceException(role, item.id),
            ).length;
            return (
              <Fragment key={id}>
                <tr>
                  <th scope="row">
                    <button
                      type="button"
                      className="accounts__expand"
                      aria-expanded={expanded}
                      aria-label={`${expanded ? '收合' : '展開'}${subsystemName(id)}的設備`}
                      disabled={devices.length === 0}
                      onClick={() => {
                        const next = new Set(open);
                        if (expanded) next.delete(id);
                        else next.add(id);
                        setOpen(next);
                      }}
                    >
                      {expanded ? '▾' : '▸'} {devices.length}
                    </button>
                    <button
                      disabled={locked}
                      title="整列切換"
                      onClick={() =>
                        apply(
                          setGrants(
                            state,
                            role.id,
                            permissionActions.map(({ key }) => ({
                              subsystemId: id,
                              action: key,
                            })),
                          ),
                        )
                      }
                    >
                      {subsystemName(id)}
                    </button>
                    {exceptions > 0 && (
                      <span className="accounts__tag">{exceptions} 台例外</span>
                    )}
                  </th>
                  {permissionActions.map(({ key, label }) => (
                    <td key={key}>
                      <input
                        type="checkbox"
                        aria-label={`${subsystemName(id)} ${label}`}
                        checked={locked || has(id, key)}
                        disabled={disabled(id, key)}
                        onChange={() =>
                          apply(toggleGrant(state, role.id, id, key))
                        }
                      />
                    </td>
                  ))}
                </tr>
                {expanded &&
                  devices.map((device) => {
                    const actions = deviceActionsOf(role, id, device.id);
                    const own = hasDeviceException(role, device.id);
                    return (
                      <tr key={device.id} className="accounts__device">
                        <th scope="row">
                          <span>{device.name}</span>
                          {own && (
                            <>
                              <span className="accounts__tag">例外</span>
                              <button
                                type="button"
                                className="accounts__reset"
                                disabled={locked}
                                onClick={() =>
                                  apply(
                                    clearDeviceException(
                                      state,
                                      role.id,
                                      device.id,
                                    ),
                                  )
                                }
                              >
                                沿用子系統
                              </button>
                            </>
                          )}
                        </th>
                        {permissionActions.map(({ key, label }) =>
                          deviceActions.includes(key) ? (
                            <td key={key}>
                              <input
                                type="checkbox"
                                aria-label={`${device.name} ${label}`}
                                checked={actions.includes(key)}
                                disabled={
                                  locked ||
                                  !has(id, 'view') ||
                                  ((key === 'scheduleTargets' ||
                                    key === 'schedulePublish') &&
                                    !actions.includes('scheduleTime'))
                                }
                                onChange={() =>
                                  apply(
                                    toggleDeviceGrant(
                                      state,
                                      role.id,
                                      id,
                                      device.id,
                                      key,
                                    ),
                                  )
                                }
                              />
                            </td>
                          ) : (
                            <td key={key} className="accounts__na">
                              —
                            </td>
                          ),
                        )}
                      </tr>
                    );
                  })}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      <p className="accounts__note">
        沒有「查看圖控」就沒有其他權限；增刪排程設備與排程發布須先能調整排程時間。排程、手動控制與設定各自生效。勾選子系統等於授權該子系統全部設備（含之後新增）；按
        ▸ 展開可對單一設備設定例外，查看與設定以子系統為單位。
      </p>
    </section>
  );
}
