import { useCallback, useState } from 'react';
import {
  type AlarmLevel,
  type EquipmentData,
  loadEquipmentData,
  saveEquipmentData,
  placeOf,
  siteInfo,
  groupTarget,
  resolveTarget,
  targetHref,
  equipmentAppears,
} from '@/features/equipment';
import {
  addFloorGroups,
  addGroup,
  addMembers,
  type AlarmGroup,
} from '@/features/alarms/alarm-groups';
import { AlarmGroupTable } from '@/features/alarms/AlarmGroupTable';
import { AlarmOverview } from '@/features/alarms/AlarmOverview';
import { AlarmReactionTable } from '@/features/alarms/AlarmReactionTable';
import {
  alarmRows,
  setAlarmLevel,
  type AlarmRow,
} from '@/features/alarms/alarm-rows';
import {
  loadGroups,
  loadReactions,
  saveGroups,
  saveReactions,
} from '@/features/alarms/alarm-store';
import { AlarmTrial, type Trial } from '@/features/alarms/AlarmTrial';
import { PointAlarmDrawer } from '@/features/alarms/PointAlarmDrawer';
import { boardGroups, boardShows } from '@/features/point-board/board-pages';
import { boardPages } from '@/features/site';
import { pointLinks } from './point-links';
import { targetName } from '@/features/alarm-location/AlarmTargetField';
import '@/features/alarms/alarm-step.css';

/** 建置流程 ④ 警報：發生時的反應、警報群組與全案場總表；點位的警報條件可在側邊欄直接修改。 */
export function AlarmStep({
  pointHref,
  onOpenPoint,
}: {
  pointHref: (equipmentId: string, pointId: string) => string;
  onOpenPoint: (equipmentId: string, pointId: string) => void;
}) {
  const [site] = useState(siteInfo);
  const [data, setData] = useState(loadEquipmentData);
  const [reactions, setReactions] = useState(loadReactions);
  const [trial, setTrial] = useState<Trial>();
  const [status, setStatus] = useState('');
  // 點選總表的點位時，在側邊欄修改警報設定，不離開這一步
  const [selectedPointId, setSelectedPointId] = useState<string>();
  const closeDrawer = useCallback(() => setSelectedPointId(undefined), []);

  const place = placeOf(data, site);
  const rows = alarmRows(data, place);
  const [groups, setGroups] = useState(() => loadGroups(rows, site.pages));
  const context = { pages: site.pages, createId: () => crypto.randomUUID() };

  function changeData(next: EquipmentData) {
    setData(next);
    saveEquipmentData(next);
  }
  function changeGroups(
    next: readonly AlarmGroup[],
    message = '已儲存警報群組。',
  ) {
    setGroups(next);
    saveGroups(next);
    setStatus(message);
  }
  /** 試播顯示的切換目標，與實際警報發生時相同 */
  function rowTarget({ point, equipment }: AlarmRow) {
    const target = resolveTarget(
      point,
      equipment,
      equipmentAppears(equipment, data, boardPages(), boardShows),
    );
    return {
      page: targetName(target),
      href: targetHref(target, { pointId: point.id }),
    };
  }
  function groupTrialTarget(groupId: string) {
    const target = groupTarget(groupId, boardGroups());
    return target
      ? { page: targetName(target), href: targetHref(target, {}) }
      : { page: '（未放上點位總表，不切換）' };
  }
  function tryLevel(level: AlarmLevel) {
    const example = rows.find((row) => row.level === level);
    setTrial({
      level,
      title: example?.text ?? `${level}-3F-示範設備-觸發`,
      ...(example ? rowTarget(example) : { page: '示範子系統／3F' }),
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
        pages={site.pages}
        onChange={(next) => changeGroups(next)}
        onTry={(group, members) =>
          setTrial({
            level: group.level,
            title: `${group.level}-${group.name}`,
            sources: members.map(
              ({ equipment, point, condition }) =>
                `${equipment.name}／${point.pointName}：${condition}`,
            ),
            ...groupTrialTarget(group.id),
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
          links={pointLinks}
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
