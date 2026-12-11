import { useCallback, useState } from 'react';
import type { AlarmLevel, IoData } from '../io/io';
import { loadIo, saveIo } from '../io/io-store';
import { placeOf, siteInfo } from '../io/point-shared';
import {
  addFloorGroups,
  addGroup,
  addMembers,
  type AlarmGroup,
} from './alarm-groups';
import { AlarmGroupTable } from './AlarmGroupTable';
import { AlarmOverview } from './AlarmOverview';
import { AlarmReactionTable } from './AlarmReactionTable';
import { alarmRows, setAlarmLevel, type AlarmRow } from './alarm-rows';
import {
  loadGroups,
  loadReactions,
  saveGroups,
  saveReactions,
} from './alarm-store';
import { AlarmTrial, type Trial } from './AlarmTrial';
import { PointAlarmDrawer } from './PointAlarmDrawer';
import '../io/io.css';
import './alarm-step.css';

/** 建置流程 ④ 警報：發生時的反應、警報群組與全案場總表；點位的警報條件可在側邊欄直接修改。 */
export function AlarmStep({
  pointHref,
  onOpenPoint,
}: {
  pointHref: (equipmentId: string, pointId: string) => string;
  onOpenPoint: (equipmentId: string, pointId: string) => void;
}) {
  const [site] = useState(siteInfo);
  const [data, setData] = useState(loadIo);
  const [reactions, setReactions] = useState(loadReactions);
  const [trial, setTrial] = useState<Trial>();
  const [status, setStatus] = useState('');
  // 點選總表的點位時，在側邊欄修改警報設定，不離開這一步
  const [selectedPointId, setSelectedPointId] = useState<string>();
  const closeDrawer = useCallback(() => setSelectedPointId(undefined), []);

  const place = placeOf(data, site);
  const rows = alarmRows(data, place);
  const [groups, setGroups] = useState(() => loadGroups(rows, site.floors));
  const context = { floors: site.floors, createId: () => crypto.randomUUID() };
  const pageOf = ({ equipment }: AlarmRow) =>
    `${site.subsystemName(equipment.subsystemId)}／${site.floorName(equipment.floorId)}`;

  function changeData(next: IoData) {
    setData(next);
    saveIo(next);
  }
  function changeGroups(
    next: readonly AlarmGroup[],
    message = '已儲存警報群組。',
  ) {
    setGroups(next);
    saveGroups(next);
    setStatus(message);
  }
  function tryLevel(level: AlarmLevel) {
    const example = rows.find((row) => row.level === level);
    setTrial({
      level,
      title: example?.text ?? `${level}-3F-示範設備-觸發`,
      page: example ? pageOf(example) : '示範子系統／3F',
    });
  }

  return (
    <div className="alarm-step">
      <AlarmReactionTable
        reactions={reactions}
        onChange={(next) => {
          setReactions(next);
          saveReactions(next);
          setStatus('已儲存發生時的反應。');
        }}
        onTry={tryLevel}
      />
      <AlarmGroupTable
        groups={groups}
        rows={rows}
        floors={site.floors}
        onChange={(next) => changeGroups(next)}
        onTry={(group, members) =>
          setTrial({
            level: group.level,
            title: `${group.level}-${group.name}`,
            sources: members.map(
              ({ equipment, point, condition }) =>
                `${equipment.name}／${point.pointName}：${condition}`,
            ),
            page: pageOf(members[0]),
          })
        }
      />
      <AlarmOverview
        rows={rows}
        groups={groups}
        site={site}
        pointHref={pointHref}
        selectedPointId={selectedPointId}
        onOpenPoint={(_, pointId) => setSelectedPointId(pointId)}
        onSetLevel={(selected, level) => {
          changeData(setAlarmLevel(data, selected, level, place));
          setStatus(`已將 ${selected.length} 則警報改為${level}。`);
        }}
        onGroup={(selected) => {
          const next = addGroup(groups, selected, context);
          changeGroups(
            next,
            `已建立「${next.at(-1)?.name}」，可在上方修改名稱、頁面與分類。`,
          );
        }}
        onFloorGroups={(selected) => {
          const { groups: next, skipped } = addFloorGroups(
            groups,
            selected,
            context,
          );
          changeGroups(
            next,
            `已將 ${selected.length - skipped} 則依樓層加入群組。${skipped ? `其餘 ${skipped} 則無法判斷是火警或故障，請手動加入。` : ''}`,
          );
        }}
        onJoin={(selected, id) =>
          changeGroups(
            addMembers(groups, id, selected),
            `已將 ${selected.length} 則加入群組。`,
          )
        }
      />
      <output className="alarm-step__status" aria-live="polite">
        {status}
      </output>
      {selectedPointId && (
        <PointAlarmDrawer
          key={selectedPointId}
          data={data}
          pointId={selectedPointId}
          pointHref={pointHref}
          onOpenPoint={onOpenPoint}
          onChange={changeData}
          onClose={closeDrawer}
        />
      )}
      {trial && (
        <AlarmTrial
          trial={trial}
          reaction={reactions[trial.level]}
          onClose={() => setTrial(undefined)}
        />
      )}
    </div>
  );
}
