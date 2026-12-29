import type { AlarmLevel } from '@/features/equipment';
import type { AlarmGroup } from '../model/alarm-groups';
import { alarmLevels, type AlarmRow } from '../model/alarm-rows';

/** 對選取的警報批次改等級、建立群組或加入既有群組。 */
export function AlarmBulkBar({
  selected,
  groups,
  nextLevel,
  onNextLevel,
  onSetLevel,
  onGroup,
  onFloorGroups,
  onJoin,
  onDone,
}: {
  selected: readonly AlarmRow[];
  groups: readonly AlarmGroup[];
  nextLevel: AlarmLevel;
  onNextLevel: (level: AlarmLevel) => void;
  onSetLevel: (rows: readonly AlarmRow[], level: AlarmLevel) => void;
  onGroup: (rows: readonly AlarmRow[]) => void;
  onFloorGroups: (rows: readonly AlarmRow[]) => void;
  onJoin: (rows: readonly AlarmRow[], groupId: string) => void;
  /** 操作完成後清除選取 */
  onDone: () => void;
}) {
  return (
    <div className="alarm-bulk" aria-live="polite">
      <span>已選 {selected.length} 則</span>
      <label>
        等級改為
        <select
          value={nextLevel}
          onChange={(event) => onNextLevel(event.target.value as AlarmLevel)}
        >
          {alarmLevels.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={selected.length === 0}
        onClick={() => {
          onSetLevel(selected, nextLevel);
          onDone();
        }}
      >
        套用
      </button>
      <button
        type="button"
        disabled={selected.length === 0}
        onClick={() => {
          onGroup(selected);
          onDone();
        }}
      >
        建立為一個群組
      </button>
      <button
        type="button"
        disabled={selected.length === 0}
        title="依點位的樓層，將火警與故障分別建立群組"
        onClick={() => {
          onFloorGroups(selected);
          onDone();
        }}
      >
        依樓層批次建立群組
      </button>
      <select
        aria-label="將選取的警報加入既有群組"
        value=""
        disabled={selected.length === 0 || groups.length === 0}
        onChange={(event) => {
          onJoin(selected, event.currentTarget.value);
          onDone();
        }}
      >
        <option value="">加入既有群組…</option>
        {groups.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}
