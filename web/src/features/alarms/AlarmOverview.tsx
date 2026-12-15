import { useState } from 'react';
import type { AlarmLevel } from '@/features/io/io';
import type { siteInfo } from '@/features/io/point-shared';
import { SubsystemSelect } from '@/features/subsystems/SubsystemSelect';
import { groupOf, type AlarmGroup } from './alarm-groups';
import { alarmLevels, type AlarmRow } from './alarm-rows';

const views = {
  set: '已設警報',
  problem: '設定不完整',
  unset: '未設警報',
} as const;
type View = keyof typeof views;

const viewOf = ({ level, problem }: AlarmRow): View =>
  problem ? 'problem' : level ? 'set' : 'unset';

/** 全案場的警報：檢查漏設、批次改等級，並可建立群組。 */
export function AlarmOverview({
  rows,
  groups,
  site,
  pointHref,
  selectedPointId,
  onOpenPoint,
  onSetLevel,
  onGroup,
  onFloorGroups,
  onJoin,
}: {
  rows: readonly AlarmRow[];
  groups: readonly AlarmGroup[];
  site: ReturnType<typeof siteInfo>;
  pointHref: (equipmentId: string, pointId: string) => string;
  /** 側邊欄正在修改的點位 */
  selectedPointId?: string;
  onOpenPoint: (equipmentId: string, pointId: string) => void;
  onSetLevel: (rows: readonly AlarmRow[], level: AlarmLevel) => void;
  /** 將選取的警報建立為一個群組 */
  onGroup: (rows: readonly AlarmRow[]) => void;
  /** 依樓層與火警、故障分別建立群組 */
  onFloorGroups: (rows: readonly AlarmRow[]) => void;
  onJoin: (rows: readonly AlarmRow[], groupId: string) => void;
}) {
  const [view, setView] = useState<View>('set');
  const [subsystemId, setSubsystemId] = useState('all');
  const [floorId, setFloorId] = useState('all');
  const [level, setLevel] = useState('all');
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [nextLevel, setNextLevel] = useState<AlarmLevel>('重大');

  const placed = rows.filter(
    ({ equipment }) =>
      (subsystemId === 'all' || equipment.subsystemId === subsystemId) &&
      (floorId === 'all' || equipment.floorId === floorId),
  );
  const shownLevel = (row: AlarmRow) =>
    groupOf(groups, row.key)?.level ?? row.level;
  const visible = placed.filter(
    (row) =>
      viewOf(row) === view &&
      (view !== 'set' || level === 'all' || shownLevel(row) === level),
  );
  const canPick = (row: AlarmRow) =>
    viewOf(row) === 'set' && !groupOf(groups, row.key);
  const pickable = visible.filter(canPick);
  // 只對看得到的項目操作，篩選後隱藏的不會被改到
  const selected = pickable.filter(({ key }) => picked.has(key));
  const allPicked = pickable.length > 0 && selected.length === pickable.length;

  function toggle(keys: readonly string[], on: boolean) {
    const next = new Set(picked);
    for (const key of keys)
      if (on) next.add(key);
      else next.delete(key);
    setPicked(next);
  }

  return (
    <section className="panel alarm-section" aria-labelledby="alarm-overview">
      <h2 id="alarm-overview">警報總表</h2>
      <p className="hint">
        點選點位名稱可在側邊欄修改警報條件、等級與文字；這裡批次改的等級也會同步到點位。
      </p>
      <div className="alarm-filters">
        <div className="segmented" role="group" aria-label="顯示">
          {(Object.keys(views) as View[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => setView(key)}
            >
              {views[key]}（{placed.filter((row) => viewOf(row) === key).length}
              ）
            </button>
          ))}
        </div>
        <SubsystemSelect
          aria-label="篩選子系統"
          items={site.enabledSubsystems}
          allLabel="全部子系統"
          value={subsystemId}
          onSelect={setSubsystemId}
        />
        <select
          aria-label="篩選頁面"
          value={floorId}
          onChange={(event) => setFloorId(event.target.value)}
        >
          <option value="all">全部頁面</option>
          {[...site.floors].reverse().map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        {view === 'set' && (
          <select
            aria-label="篩選等級"
            value={level}
            onChange={(event) => setLevel(event.target.value)}
          >
            <option value="all">全部等級</option>
            {alarmLevels.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        )}
      </div>
      {view === 'set' && (
        <div className="alarm-bulk" aria-live="polite">
          <span>已選 {selected.length} 則</span>
          <label>
            等級改為
            <select
              value={nextLevel}
              onChange={(event) =>
                setNextLevel(event.target.value as AlarmLevel)
              }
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
              setPicked(new Set());
            }}
          >
            套用
          </button>
          <button
            type="button"
            disabled={selected.length === 0}
            onClick={() => {
              onGroup(selected);
              setPicked(new Set());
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
              setPicked(new Set());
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
              setPicked(new Set());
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
      )}
      <div className="alarm-scroll">
        <table className="alarm-table">
          <thead>
            <tr>
              {view === 'set' && (
                <th scope="col">
                  <input
                    type="checkbox"
                    aria-label="選取目前列出的警報"
                    checked={allPicked}
                    disabled={pickable.length === 0}
                    onChange={() =>
                      toggle(
                        pickable.map(({ key }) => key),
                        !allPicked,
                      )
                    }
                  />
                </th>
              )}
              <th scope="col">點位／設備</th>
              <th scope="col">子系統／頁面</th>
              {view === 'set' && (
                <>
                  <th scope="col">觸發條件</th>
                  <th scope="col">等級</th>
                  <th scope="col">警報文字</th>
                </>
              )}
              {view === 'problem' && <th scope="col">需要處理</th>}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan={6}>沒有符合的點位。</td>
              </tr>
            )}
            {visible.map((row) => {
              const { key, point, equipment } = row;
              const group = groupOf(groups, key);
              const name = point.pointName || '（未命名）';
              return (
                <tr
                  key={key}
                  data-selected={point.id === selectedPointId || undefined}
                >
                  {view === 'set' && (
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`選取 ${equipment.name} ${name} ${row.condition}`}
                        title={group && `已加入「${group.name}」`}
                        checked={!group && picked.has(key)}
                        disabled={!canPick(row)}
                        onChange={(event) =>
                          toggle([key], event.currentTarget.checked)
                        }
                      />
                    </td>
                  )}
                  <th scope="row">
                    <a
                      href={pointHref(equipment.id, point.id)}
                      aria-current={point.id === selectedPointId || undefined}
                      onClick={(event) => {
                        event.preventDefault();
                        onOpenPoint(equipment.id, point.id);
                      }}
                    >
                      {name}
                    </a>
                    <small className="alarm-muted"> {equipment.name}</small>
                  </th>
                  <td className="alarm-muted">
                    {site.subsystemName(equipment.subsystemId)}／
                    {site.floorName(equipment.floorId)}
                  </td>
                  {view === 'set' && (
                    <>
                      <td>{row.condition}</td>
                      <td>
                        <span
                          className="alarm-badge"
                          data-level={shownLevel(row)}
                        >
                          {shownLevel(row)}
                        </span>
                      </td>
                      <td className="alarm-cell--text">
                        <span title={group ? undefined : row.text}>
                          {group ? `群組「${group.name}」` : row.text}
                        </span>
                      </td>
                    </>
                  )}
                  {view === 'problem' && (
                    <td className="field-error">{row.problem}</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
