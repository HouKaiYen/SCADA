import type { AlarmRow } from './alarm-rows';

/** held：觸發後離線，尚無法確認是否恢復，仍視為觸發 */
export type SignalState = 'normal' | 'active' | 'offline' | 'held';

/** 觸發中的點位離線時保留觸發，讀到正常才解除。 */
export const holdState = (
  current: 'normal' | 'active' | 'offline',
  wasActive: boolean,
): SignalState => (current === 'offline' && wasActive ? 'held' : current);

export const isActive = (state: SignalState) =>
  state === 'active' || state === 'held';

export type GroupStatus = {
  /** incomplete：有成員離線，不可視為正常；none：沒有可用的成員 */
  readonly state: 'none' | 'normal' | 'active' | 'incomplete';
  readonly active: readonly AlarmRow[];
  readonly offline: number;
};

/** 任一成員觸發即為觸發；全部可讀且正常才是正常。 */
export function groupStatus(
  members: readonly AlarmRow[],
  stateOf: (row: AlarmRow) => SignalState,
): GroupStatus {
  const active = members.filter((row) => isActive(stateOf(row)));
  const offline = members.filter((row) =>
    ['offline', 'held'].includes(stateOf(row)),
  ).length;
  return {
    active,
    offline,
    state: active.length
      ? 'active'
      : offline
        ? 'incomplete'
        : members.length
          ? 'normal'
          : 'none',
  };
}
