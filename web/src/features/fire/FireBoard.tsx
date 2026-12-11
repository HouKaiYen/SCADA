import type { AlarmRow } from '../alarms/alarm-rows';
import {
  groupStatus,
  type GroupStatus,
  type SignalState,
} from '../alarms/group-state';
import type { BoardGroup, BoardTile } from './fire-board';
import './fire.css';

export const statusText = ({ state, active, offline }: GroupStatus) =>
  state === 'active'
    ? `${active.length} 點觸發${offline ? '，有離線' : ''}`
    : state === 'incomplete'
      ? `${offline} 點離線`
      : state === 'normal'
        ? '正常'
        : '無點位';

/** 各樓層的警報群組；監控與工程預覽共用。 */
export function FireBoard({
  tiles,
  stateOf,
  isPending,
  selectedId,
  onSelect,
}: {
  tiles: readonly BoardTile[];
  stateOf: (row: AlarmRow) => SignalState;
  /** 有尚未確認的觸發 */
  isPending: (group: BoardGroup) => boolean;
  selectedId?: string;
  onSelect?: (id: string | undefined) => void;
}) {
  return (
    <ul className="fire-floors" aria-label="各樓層警報群組">
      {tiles.map(({ id, name, groups }) => {
        const statuses = groups.map((item) => ({
          ...item,
          status: groupStatus(item.members, stateOf),
        }));
        // 群組已依等級排列，第一個觸發的即最嚴重
        const tone =
          statuses.find(({ status }) => status.state === 'active')?.group
            .level ??
          (statuses.some(({ status }) => status.state === 'incomplete')
            ? 'incomplete'
            : undefined);
        return (
          <li key={id}>
            <button
              type="button"
              className="fire-floor"
              data-tone={tone}
              data-pending={groups.some(isPending) || undefined}
              aria-pressed={id === selectedId}
              disabled={!onSelect}
              onClick={() => onSelect?.(id === selectedId ? undefined : id)}
            >
              <strong>{name}</strong>
              {statuses.map(({ group, members, status }) => (
                <span
                  key={group.id}
                  className="fire-total"
                  data-state={status.state}
                  data-level={group.level}
                >
                  <span>{group.category ?? group.name}</span>
                  <span>
                    {statusText(status)}
                    {status.state === 'active' &&
                      (isPending({ group, members }) ? '・未確認' : '・已確認')}
                  </span>
                </span>
              ))}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
