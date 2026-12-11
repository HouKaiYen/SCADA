import { useState } from 'react';
import { addFloorGroups } from '../alarms/alarm-groups';
import { alarmRows } from '../alarms/alarm-rows';
import { loadGroups, saveGroups } from '../alarms/alarm-store';
import { loadIo } from '../io/io-store';
import { placeOf, siteInfo } from '../io/point-shared';
import {
  boardTiles,
  isOnBoard,
  ungroupedPanelRows,
  withMembers,
} from './fire-board';
import { FireBoard } from './FireBoard';
import { loadBoardChoices, saveBoardChoices } from './fire-store';
import '../alarms/alarm-step.css';
import '../io/io.css';

/** 工程區受信總機頁：選擇要放上來的警報群組。群組在「警報」步驟建立。 */
export function FireEditor() {
  const [site] = useState(siteInfo);
  const [data] = useState(loadIo);
  const rows = alarmRows(data, placeOf(data, site));
  const [groups, setGroups] = useState(() => loadGroups(rows, site.floors));
  const [choices, setChoices] = useState(loadBoardChoices);
  const [status, setStatus] = useState('');
  const board = withMembers(groups, rows);
  const shown = board.filter((item) => isOnBoard(item, choices));
  const ungrouped = ungroupedPanelRows(rows, groups);
  const alarmsLink = <a href="/engineering?step=alarms">警報</a>;

  function choose(ids: readonly string[], on: boolean) {
    const next = {
      ...choices,
      ...Object.fromEntries(ids.map((id) => [id, on])),
    };
    setChoices(next);
    saveBoardChoices(next);
    setStatus('已儲存。');
  }

  return (
    <div className="alarm-step">
      {ungrouped.length > 0 && (
        <div className="fire-notice">
          <span>
            受信總機有 {ungrouped.length}{' '}
            則警報還沒加入群組，會各自警報，不會出現在下面的樓層。
          </span>
          <button
            type="button"
            onClick={() => {
              const result = addFloorGroups(groups, ungrouped, {
                floors: site.floors,
                createId: () => crypto.randomUUID(),
              });
              setGroups(result.groups);
              saveGroups(result.groups);
              setStatus(
                `已將 ${ungrouped.length - result.skipped} 則加入樓層群組。${result.skipped ? `其餘 ${result.skipped} 則無法判斷分類，請到「警報」手動加入。` : ''}`,
              );
            }}
          >
            依樓層批次加入群組
          </button>
        </div>
      )}
      <section className="panel alarm-section">
        <h2>畫面預覽</h2>
        <p className="hint">同一頁面（樓層）的群組排在同一格，等級高的在前。</p>
        {shown.length ? (
          <FireBoard
            tiles={boardTiles(shown, site.floors)}
            stateOf={() => 'normal'}
            isPending={() => false}
          />
        ) : (
          <p>尚未放上任何群組。</p>
        )}
      </section>
      <section className="panel alarm-section">
        <h2>
          要放上來的警報群組（{shown.length}／{groups.length}）
        </h2>
        <p className="hint">
          群組的名稱、頁面、分類與點位在{alarmsLink}步驟設定。
        </p>
        {groups.length === 0 ? (
          <p>尚未建立警報群組，請先到{alarmsLink}建立。</p>
        ) : (
          <div className="alarm-scroll">
            <table className="alarm-table">
              <thead>
                <tr>
                  <th scope="col">
                    <input
                      type="checkbox"
                      aria-label="顯示所有群組"
                      checked={shown.length === groups.length}
                      onChange={(event) =>
                        choose(
                          groups.map(({ id }) => id),
                          event.currentTarget.checked,
                        )
                      }
                    />
                  </th>
                  <th scope="col">群組</th>
                  <th scope="col">頁面</th>
                  <th scope="col">分類</th>
                  <th scope="col">等級</th>
                  <th scope="col">點位</th>
                </tr>
              </thead>
              <tbody>
                {board.map((item) => {
                  const { group, members } = item;
                  return (
                    <tr key={group.id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`顯示 ${group.name}`}
                          checked={isOnBoard(item, choices)}
                          onChange={(event) =>
                            choose([group.id], event.currentTarget.checked)
                          }
                        />
                      </td>
                      <th scope="row">{group.name}</th>
                      <td>
                        {group.floorId
                          ? site.floorName(group.floorId)
                          : '未指定'}
                      </td>
                      <td>{group.category ?? '—'}</td>
                      <td>
                        <span className="alarm-badge" data-level={group.level}>
                          {group.level}
                        </span>
                      </td>
                      <td>{members.length}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <output className="alarm-step__status" aria-live="polite">
        {status}
      </output>
    </div>
  );
}
