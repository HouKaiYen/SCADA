import { useState } from 'react';
import { groupOf } from '../alarms/alarm-groups';
import { alarmRows, type AlarmRow } from '../alarms/alarm-rows';
import { loadGroups } from '../alarms/alarm-store';
import {
  groupStatus,
  holdState,
  isActive,
  type SignalState,
} from '../alarms/group-state';
import { demoReadings, loadIo } from '../io/io-store';
import { placeOf, siteInfo } from '../io/point-shared';
import { isAlarm, simValue, type Simulation } from '../io/simulation';
import {
  boardTiles,
  isOnBoard,
  ungroupedPanelRows,
  withMembers,
  type BoardGroup,
} from './fire-board';
import { FireBoard, statusText } from './FireBoard';
import { FireSimulator } from './FireSimulator';
import { loadBoardChoices } from './fire-store';
import '../io/io.css';
import './fire.css';

type Message = {
  readonly id: string;
  readonly time: string;
  readonly row: AlarmRow;
  readonly recovered: boolean;
};

const nameOf = ({ point }: AlarmRow) => point.pointName || '（未命名）';

/** 監控區受信總機：各樓層的警報群組與總機訊息，不使用平面圖。 */
export function FireMonitor() {
  const [site] = useState(siteInfo);
  const [data] = useState(loadIo);
  const [rows] = useState(() => alarmRows(data, placeOf(data, site)));
  const [groups] = useState(() => loadGroups(rows, site.floors));
  const [choices] = useState(loadBoardChoices);
  const [sim, setSim] = useState<Simulation>({});
  const [selectedId, setSelectedId] = useState<string>();
  const [acknowledged, setAcknowledged] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const shown = withMembers(groups, rows).filter((item) =>
    isOnBoard(item, choices),
  );
  const tiles = boardTiles(shown, site.floors);
  // 未加入群組的總機警報沒有樓層可放，仍列在訊息中
  const ungrouped = ungroupedPanelRows(rows, groups);
  const watched = [...shown.flatMap(({ members }) => members), ...ungrouped];

  function readState({ point, code }: AlarmRow, simulation: Simulation) {
    const address = data.addresses.find(({ id }) => id === point.addressId);
    const online = data.modules.find(
      ({ id }) => id === address?.moduleId,
    )?.online;
    if (!online || simulation[point.id]?.offline) return 'offline';
    const value = simValue(point, simulation, demoReadings);
    return isAlarm(point, value) &&
      (code === undefined || String(value) === code)
      ? 'active'
      : 'normal';
  }
  const statesOf = (
    simulation: Simulation,
    previous?: ReadonlyMap<string, SignalState>,
  ) =>
    new Map(
      watched.map((row) => [
        row.key,
        holdState(
          readState(row, simulation),
          isActive(previous?.get(row.key) ?? 'normal'),
        ),
      ]),
    );
  const [states, setStates] = useState(() => statesOf({}));
  const stateOf = ({ key }: AlarmRow) => states.get(key) ?? 'offline';
  const activeIn = (current: ReadonlyMap<string, SignalState>) =>
    watched.filter(({ key }) => isActive(current.get(key) ?? 'normal'));
  const [messages, setMessages] = useState<readonly Message[]>(() =>
    activeIn(states).map((row) => ({
      id: row.key,
      time: '進入頁面前',
      row,
      recovered: false,
    })),
  );

  /** 模擬讀值改變：記錄觸發與恢復，恢復後再次觸發需重新確認。 */
  function simulate(next: Simulation) {
    const nextStates = statesOf(next, states);
    const before = activeIn(states);
    const after = activeIn(nextStates);
    const time = new Date().toLocaleTimeString('zh-TW', { hour12: false });
    const entry = (row: AlarmRow, recovered: boolean): Message => ({
      id: crypto.randomUUID(),
      time,
      row,
      recovered,
    });
    setMessages((current) =>
      [
        ...after
          .filter((row) => !before.includes(row))
          .map((row) => entry(row, false)),
        ...before
          .filter((row) => !after.includes(row))
          .map((row) => entry(row, true)),
        ...current,
      ].slice(0, 100),
    );
    setAcknowledged(
      (current) =>
        new Set(after.map(({ key }) => key).filter((key) => current.has(key))),
    );
    setStates(nextStates);
    setSim(next);
  }

  const isPending = ({ members }: BoardGroup) =>
    groupStatus(members, stateOf).active.some(
      ({ key }) => !acknowledged.has(key),
    );
  const categories = [
    ...new Set(shown.map(({ group }) => group.category ?? '未分類')),
  ].map((category) => {
    const active = shown.filter(
      ({ group, members }) =>
        (group.category ?? '未分類') === category &&
        groupStatus(members, stateOf).state === 'active',
    );
    const severe = active.some(({ group }) => group.level === '重大');
    return {
      category,
      count: active.length,
      tone: !active.length ? 'normal' : severe ? '重大' : '一般',
    };
  });
  const offline = watched.filter((row) =>
    ['offline', 'held'].includes(stateOf(row)),
  ).length;
  const selected = tiles.find(({ id }) => id === selectedId);
  const selectedKeys = new Set(
    selected?.groups.flatMap(({ group }) => group.members),
  );
  const shownMessages = messages.filter(
    ({ row }) => !selected || selectedKeys.has(row.key),
  );

  if (!shown.length)
    return (
      <p className="panel">
        尚未放上警報群組，請由工程人員在「警報」建立群組，再到「圖控」的消防選擇。
      </p>
    );

  return (
    <div className="fire">
      <div className="fire-summary" role="status">
        {categories.map(({ category, count, tone }) => (
          <span key={category} data-tone={tone}>
            {category} <strong>{count}</strong> 組
          </span>
        ))}
        <span data-tone={offline ? 'incomplete' : 'normal'}>
          {offline ? `${offline} 則訊號離線，無法確認是否正常` : '訊號讀取正常'}
        </span>
      </div>
      {ungrouped.length > 0 && (
        <p className="fire-notice">
          受信總機有 {ungrouped.length}{' '}
          則警報未加入群組，觸發時只列在右側訊息，不會出現在樓層。
        </p>
      )}
      <FireSimulator groups={shown} sim={sim} onChange={simulate} />
      <div className="fire__body">
        <FireBoard
          tiles={tiles}
          stateOf={stateOf}
          isPending={isPending}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
        <div className="fire-side">
          {selected && (
            <section className="panel fire-panel">
              <div className="fire-panel__head">
                <h2>{selected.name}</h2>
                <button type="button" onClick={() => setSelectedId(undefined)}>
                  顯示全部樓層
                </button>
              </div>
              {selected.groups.map((item) => {
                const { group, members } = item;
                const status = groupStatus(members, stateOf);
                return (
                  <div key={group.id} className="fire-detail">
                    <div className="fire-panel__head">
                      <h3>
                        {group.name}：{statusText(status)}
                      </h3>
                      {isPending(item) && (
                        <button
                          type="button"
                          className="primary"
                          aria-label={`確認 ${group.name}`}
                          onClick={() =>
                            setAcknowledged(
                              new Set([
                                ...acknowledged,
                                ...status.active.map(({ key }) => key),
                              ]),
                            )
                          }
                        >
                          確認
                        </button>
                      )}
                    </div>
                    <ul>
                      {members.map((row) => {
                        const state = stateOf(row);
                        return (
                          <li
                            key={row.key}
                            data-state={isActive(state) ? 'active' : state}
                          >
                            <span>{nameOf(row)}</span>
                            <span>
                              {isActive(state)
                                ? `${row.condition}${state === 'held' ? '（離線）' : ''}`
                                : state === 'offline'
                                  ? '離線'
                                  : `無${row.condition}`}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </section>
          )}
          <section className="panel fire-panel">
            <h2>{selected && `${selected.name} `}受信總機訊息</h2>
            {shownMessages.length === 0 && <p>目前沒有訊息。</p>}
            <ol className="fire-messages">
              {shownMessages.map(({ id, time, row, recovered }) => {
                const group = groupOf(groups, row.key);
                return (
                  <li key={id}>
                    <time>{time}</time>
                    <span
                      className="fire-tag"
                      data-tone={
                        recovered ? 'normal' : (group?.level ?? row.level)
                      }
                    >
                      {recovered ? '恢復' : (group?.category ?? '警報')}
                    </span>
                    <span>
                      {group ? group.name : '未加入群組'}｜{nameOf(row)}{' '}
                      {row.condition}
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
