import type { AlarmRow } from '@/features/alarms';

/** 群組成員或設備、點位的警報，以及是否發生。 */
export function AlarmRows({
  rows,
  showPoint,
  stateOf,
}: {
  rows: readonly AlarmRow[];
  /** 群組與設備列出點位名稱 */
  showPoint: boolean;
  stateOf: (row: AlarmRow) => 'normal' | 'active' | 'offline';
}) {
  if (!rows.length) return <p className="hint">沒有設定警報。</p>;
  return (
    <ul className="point-board__alarms">
      {rows.map((row) => {
        const state = stateOf(row);
        return (
          <li key={row.key} data-state={state}>
            <span>
              {/* 只列點位名稱，設備名稱可在滑鼠停留時看到 */}
              {showPoint && (
                <span title={row.equipment.name}>{row.point.pointName}：</span>
              )}
              {row.condition}
            </span>
            <span>
              {state === 'active'
                ? '發生'
                : state === 'offline'
                  ? '離線'
                  : '正常'}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
