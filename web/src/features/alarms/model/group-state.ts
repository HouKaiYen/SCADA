import type { AlarmRow } from './alarm-rows';

export type SignalState = 'normal' | 'active' | 'offline';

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
  const active = members.filter((row) => stateOf(row) === 'active');
  const offline = members.filter((row) => stateOf(row) === 'offline').length;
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
