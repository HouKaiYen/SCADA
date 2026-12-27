/** 目前角色的授權（子系統授權＋單一設備例外），與伺服器判斷方式相同。 */
export type Grants = {
  readonly fullAccess: boolean;
  readonly subsystems: readonly {
    readonly id: string;
    readonly actions: readonly string[];
  }[];
  readonly devices: readonly {
    readonly equipmentId: string;
    readonly actions: readonly string[];
  }[];
  /** 另外授予的開關權（例如 automationSwitch） */
  readonly switches?: readonly string[];
};

export type GrantPlace = {
  readonly subsystemId?: string;
  readonly equipmentId?: string;
};

/** 可否對某位置的設備執行動作；設備有例外時只依例外。授權載入前一律不可。 */
export function allows(
  grants: Grants | undefined,
  action: string,
  { subsystemId, equipmentId }: GrantPlace,
) {
  if (!grants) return false;
  if (grants.fullAccess) return true;
  const device = grants.devices.find(
    (item) => item.equipmentId === equipmentId,
  );
  const granted =
    device ?? grants.subsystems.find((item) => item.id === subsystemId);
  return !!granted && granted.actions.includes(action);
}

/** 是否有某項開關權：工程人員一律有，其他角色要另外授予。授權載入前一律不可。 */
export const hasSwitch = (grants: Grants | undefined, name: string) =>
  !!grants && (grants.fullAccess || !!grants.switches?.includes(name));
