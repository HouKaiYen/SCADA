import { Fragment, useState } from 'react';
import { loadEquipmentData } from '@/features/equipment';
import {
  hasDeviceException,
  permissionActions,
  setGrants,
  switchActions,
  toggleGrant,
  toggleSwitch,
  type AccountState,
  type PermissionAction,
  type Result,
} from '../model/account-model';
import { subsystemIds, subsystemName } from '../api/account-store';
import { DeviceGrantRow } from './DeviceGrantRow';

/** 選取角色的授權：全案場開關與各子系統、設備的權限。 */
export function GrantMatrix({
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
                  devices.map((device) => (
                    <DeviceGrantRow
                      key={device.id}
                      state={state}
                      role={role}
                      subsystemId={id}
                      device={device}
                      apply={apply}
                    />
                  ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      <p className="accounts__note">
        沒有「查看圖控」就沒有其他權限；增刪排程設備與排程發布須先能調整排程時間。排程與手動控制各自生效。勾選子系統等於授權該子系統全部設備（含之後新增）；按
        ▸ 展開可對單一設備設定例外，查看以子系統為單位。
      </p>
    </section>
  );
}
