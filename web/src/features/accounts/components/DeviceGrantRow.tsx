import {
  clearDeviceException,
  deviceActions,
  deviceActionsOf,
  hasDeviceException,
  permissionActions,
  toggleDeviceGrant,
  type AccountState,
  type Result,
} from '../model/account-model';

/** 展開子系統後的單一設備例外授權列。 */
export function DeviceGrantRow({
  state,
  role,
  subsystemId,
  device,
  apply,
}: {
  state: AccountState;
  role: AccountState['roles'][number];
  subsystemId: string;
  device: { readonly id: string; readonly name: string };
  apply: (result: Result) => boolean;
}) {
  const locked = role.admin;
  const canView = (role.grants[subsystemId] ?? []).includes('view');
  const actions = deviceActionsOf(role, subsystemId, device.id);
  const own = hasDeviceException(role, device.id);
  return (
    <tr className="accounts__device">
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
                apply(clearDeviceException(state, role.id, device.id))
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
                !canView ||
                ((key === 'scheduleTargets' || key === 'schedulePublish') &&
                  !actions.includes('scheduleTime'))
              }
              onChange={() =>
                apply(
                  toggleDeviceGrant(
                    state,
                    role.id,
                    subsystemId,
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
}
