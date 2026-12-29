import { createElement } from 'react';
import { ControlSummary } from '@/features/control-history';
import { highestAlarmLevel, type AlarmRow } from '@/features/alarms';
import { useMonitoredDevices } from '@/features/graphics';
import { pointsOf, type Point } from '@/features/equipment';
import {
  rowState,
  type BoardContext,
  type BoardEntry,
} from '../model/board-context';
import {
  equipmentTile,
  groupTile,
  pointTile,
  type TileView,
} from '../model/tile-view';

/** 點位總表的狀態、標記與確認；監控與工程預覽共用。`entries` 為畫面上的格子。 */
export function useBoardView(
  context: BoardContext,
  entries: readonly BoardEntry[],
  { preview }: { preview?: boolean } = {},
) {
  const monitored = useMonitoredDevices(context.data, {
    shown: entries.flatMap((entry) =>
      entry.kind === 'group'
        ? entry.alarms.map((row) => row.point)
        : pointsOf(context.data.points, entry.equipment.id),
    ),
    controlSummary: (pointId, arming) =>
      createElement(ControlSummary, { pointId, arming }),
    preview,
  });
  const stateOf = (row: AlarmRow) =>
    rowState(
      row,
      context.data,
      preview ? undefined : !!monitored.alarmOf(row.point),
    );

  /** 這一格發生中的警報：監控取伺服器事件，工程預覽依讀值。 */
  function alarmsOf(entry: BoardEntry) {
    const rows = entry.alarms.filter((row) => stateOf(row) === 'active');
    if (preview)
      return {
        count: rows.length,
        level: highestAlarmLevel(rows.map((row) => row.level)),
        pending: rows.map(({ key }) => key),
      };
    const points: readonly Point[] =
      entry.kind === 'group'
        ? rows.map((row) => row.point)
        : entry.kind === 'point'
          ? [entry.point]
          : pointsOf(context.data.points, entry.equipment.id);
    const found = [...new Set(points)].flatMap((point) => {
      const alarm = monitored.alarmOf(point);
      return alarm ? [alarm] : [];
    });
    return {
      count: found.length,
      level: highestAlarmLevel(found.map(({ level }) => level)),
      pending: [...new Set(found.flatMap((item) => item.unacknowledged))],
    };
  }

  // 同一次繪製中一格會用到好幾次（格子、卡片、是否待確認），只算一次
  const views = new Map<BoardEntry, TileView>();
  function view(entry: BoardEntry) {
    const known = views.get(entry) ?? tileOf(entry);
    views.set(entry, known);
    return known;
  }

  function tileOf(entry: BoardEntry): TileView {
    const alarms = alarmsOf(entry);
    if (entry.kind === 'group') return groupTile(entry, stateOf, alarms);
    if (entry.kind === 'equipment')
      return equipmentTile({
        alarms,
        device: monitored.deviceOf(entry.equipment),
        points: pointsOf(context.data.points, entry.equipment.id),
        runPointId: entry.equipment.runPointId,
        valueOf: monitored.valueOf,
      });
    return pointTile({
      alarms,
      point: entry.point,
      offline: monitored.isOffline(entry.point),
      disabled: monitored.isDisabled(entry.point),
      value: monitored.valueOf(entry.point),
      own: monitored.deviceOf(entry.equipment),
      device: monitored.deviceOf(entry.equipment, entry.point.id),
    });
  }

  const { alarmState } = monitored;
  return {
    view,
    controlNotice: monitored.controlNotice,
    stateOf,
    isPending: (entry: BoardEntry) => view(entry).pending.length > 0,
    /** 確認這些警報事件；沒有權限時為 undefined */
    acknowledge: alarmState.acknowledge,
    isSending: alarmState.isSending,
    hasFailed: alarmState.hasFailed,
    acknowledgeDevice: monitored.acknowledge,
  };
}
