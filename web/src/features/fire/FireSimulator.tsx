import type { AlarmRow } from '../alarms/alarm-rows';
import type { Simulation } from '../io/simulation';
import type { BoardGroup } from './fire-board';

/** 預覽用：模擬群組成員送來的訊號。 */
export function FireSimulator({
  groups,
  sim,
  onChange,
}: {
  groups: readonly BoardGroup[];
  sim: Simulation;
  onChange: (sim: Simulation) => void;
}) {
  const raise = (rows: readonly AlarmRow[]) =>
    onChange({
      ...sim,
      ...Object.fromEntries(
        rows.map(({ point, code }) => [
          point.id,
          { value: code ?? (point.alarm.condition === 'off' ? 0 : 1) },
        ]),
      ),
    });
  const categories = [...new Set(groups.map(({ group }) => group.category))];
  // 下一個尚未模擬的群組，優先選點位多的，看得出彙總效果
  const next = (category: string | undefined) =>
    groups
      .filter(
        ({ group, members }) =>
          group.category === category &&
          members.length > 0 &&
          members.every(({ point }) => !sim[point.id]),
      )
      .sort((a, b) => b.members.length - a.members.length)[0];
  const points = groups.flatMap(({ members }) =>
    members.map(({ point }) => point.id),
  );
  return (
    <div className="fire-simulator" role="group" aria-label="模擬訊號">
      <span>模擬訊號</span>
      {categories.map((category) => {
        const target = next(category);
        return (
          <button
            key={category ?? ''}
            type="button"
            disabled={!target}
            onClick={() => target && raise(target.members)}
          >
            {category ?? '未分類'}
          </button>
        );
      })}
      <button
        type="button"
        disabled={
          !points.length || Object.values(sim).some((entry) => entry.offline)
        }
        onClick={() =>
          onChange({
            ...sim,
            ...Object.fromEntries(
              points.map((id) => [id, { ...sim[id], offline: true }]),
            ),
          })
        }
      >
        受信總機離線
      </button>
      <button
        type="button"
        disabled={!Object.keys(sim).length}
        onClick={() => onChange({})}
      >
        全部恢復
      </button>
    </div>
  );
}
