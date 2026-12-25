import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { allMessages, ConflictError } from '@/shared/api';
import { LoadError, LoadingBlock } from '@/shared/ui';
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
} from '@/features/alarms';
import { AlarmGroupTable } from '@/features/alarms';
import { AlarmOverview } from '@/features/alarms';
import { AlarmReactionSettings, useAlarmReactions } from '@/features/alarms';
import { alarmRows, setAlarmLevel, type AlarmRow } from '@/features/alarms';
import { saveAlarmGroups, useAlarmGroups } from '@/features/alarms';
import { AlarmTrial, type Trial } from '@/features/alarms';
import { PointAlarmDrawer } from '@/features/alarms';
import { useBoardGroups, useBoardPlacement } from '@/features/point-board';
import { boardPages } from '@/features/site';
import { pointLinks } from './point-links';
import { targetName } from '@/features/alarm-location';

/** 建置流程 ④ 警報：發生時的反應、警報群組與全案場總表；點位的警報條件可在側邊欄直接修改。 */
export function AlarmPage({
  pointHref,
  onOpenPoint,
}: {
  pointHref: (equipmentId: string, pointId: string) => string;
  onOpenPoint: (equipmentId: string, pointId: string) => void;
}) {
  const [site] = useState(siteInfo);
  const { shows: boardShows } = useBoardPlacement();
  const boardGroups = useBoardGroups();
  const [data, setData] = useState(loadEquipmentData);
  const reactions = useAlarmReactions();
  const [trial, setTrial] = useState<Trial>();
  const [status, setStatus] = useState('');
  // 點選總表的點位時，在側邊欄修改警報設定，不離開這一步
  const [selectedPointId, setSelectedPointId] = useState<string>();
  const closeDrawer = useCallback(() => setSelectedPointId(undefined), []);

  const place = placeOf(data, site);
  const rows = alarmRows(data, place);
  const client = useQueryClient();
  const shared = useAlarmGroups();
  const groups = shared.data?.groups ?? [];
  const context = { pages: site.pages, createId: () => crypto.randomUUID() };

  function changeData(next: EquipmentData) {
    setData(next);
    saveEquipmentData(next);
  }
  async function changeGroups(
    next: readonly AlarmGroup[],
    message = '已儲存警報群組。',
  ) {
    setStatus('');
    try {
      await saveAlarmGroups(client, next);
      setStatus(message);
    } catch (error) {
      setStatus(
        error instanceof ConflictError
          ? '警報群組已被其他人更新，已重新讀取，請再改一次。'
          : allMessages(error)
              .map(({ message }) => message)
              .join('；'),
      );
    }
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
      href: targetHref(target, {
        pointId: point.id,
        equipmentId: equipment.id,
      }),
    };
  }
  function groupTrialTarget(groupId: string) {
    const target = groupTarget(groupId, boardGroups);
    return target
      ? { page: targetName(target), href: targetHref(target, {}) }
      : { stay: '群組未放上點位總表，畫面不會切換。' };
  }
  function tryLevel(level: AlarmLevel) {
    const example = rows.find((row) => row.level === level);
    setTrial({
      level,
      title: example?.text ?? `${level}-3F-示範設備-觸發`,
      ...(example && rowTarget(example)),
    });
  }

  return (
    <div className="alarm-step">
      <AlarmReactionSettings onTry={tryLevel} />
      {shared.data ? (
        <AlarmGroupTable
          groups={groups}
          rows={rows}
          pages={site.homePages}
          onChange={(next) => void changeGroups(next)}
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
      ) : shared.isError ? (
        <LoadError
          what="警報群組"
          error={shared.error}
          onRetry={() => void shared.refetch()}
        />
      ) : (
        <LoadingBlock what="警報群組" />
      )}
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
          void changeGroups(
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
          void changeGroups(
            next,
            `已將 ${selected.length - skipped} 則依樓層加入群組。${skipped ? `其餘 ${skipped} 則無法判斷是火警或故障，請手動加入。` : ''}`,
          );
        }}
        onJoin={(selected, id) =>
          void changeGroups(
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
