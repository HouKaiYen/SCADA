import { createElement } from 'react';
import { ControlSummary } from '@/features/control-history';
import { summarizeDevice } from '@/shared/floor-plan';
import {
  groupIcon,
  groupStatus,
  highestAlarmLevel,
  type AlarmRow,
} from '@/features/alarms';
import { pointMarker, useMonitoredDevices } from '@/features/graphics';
import {
  defaultPointIcon,
  displayValue,
  pointsOf,
  type Point,
} from '@/features/equipment';
import {
  rowState,
  type BoardContext,
  type BoardEntry,
} from '../model/board-context';
import type { TileTone, TileView } from '../model/tile-view';
import { boardStatusText } from '../model/point-board';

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
    const { count, level, pending } = alarmsOf(entry);
    if (entry.kind === 'group') {
      const status = groupStatus(entry.alarms, stateOf);
      const active = status.state === 'active';
      // 有離線或沒有任何點位時無法判斷，不以正常呈現
      const unclear = status.state === 'incomplete' || status.state === 'none';
      const frame = active
        ? pending.length
          ? 'unacknowledged'
          : 'acknowledged'
        : undefined;
      return {
        status: boardStatusText(status),
        tone: active
          ? (level ?? entry.group.level)
          : unclear
            ? 'offline'
            : 'normal',
        pending,
        marker: {
          kind: groupIcon(entry.group),
          state: active ? 'fault' : unclear ? 'offline' : 'normal',
          frame,
          badge:
            frame && status.active.length > 1
              ? { type: 'count', value: status.active.length, tone: frame }
              : frame
                ? { type: frame }
                : status.offline
                  ? { type: 'offline' }
                  : null,
        },
      };
    }
    const tone: TileTone = count ? (level ?? '一般') : 'normal';
    if (entry.kind === 'equipment') {
      const device = monitored.deviceOf(entry.equipment);
      const summary = summarizeDevice(device);
      const points = pointsOf(context.data.points, entry.equipment.id);
      const empty = points.length === 0;
      const run = points.find(({ id }) => id === entry.equipment.runPointId);
      return {
        status: count
          ? `${count} 則警報`
          : empty
            ? '無點位'
            : summary.offline
              ? '有點位離線'
              : run
                ? displayValue(run, monitored.valueOf(run))
                : '正常',
        tone:
          tone === 'normal' && (empty || summary.offline) ? 'offline' : tone,
        pending,
        marker: { ...summary.icon, frame: summary.frame, badge: summary.badge },
        device,
      };
    }
    const offline = monitored.isOffline(entry.point);
    const disabled = monitored.isDisabled(entry.point);
    const single = pointMarker(
      monitored.deviceOf(entry.equipment),
      entry.point.id,
    );
    // 可控制的點位不在卡片的點位中，標記改用點位的圖示
    const summary = single && summarizeDevice(single);
    return {
      status: disabled
        ? '已停用'
        : offline
          ? '離線'
          : displayValue(entry.point, monitored.valueOf(entry.point)),
      tone: tone === 'normal' && offline ? 'offline' : tone,
      pending,
      marker: summary
        ? { ...summary.icon, frame: summary.frame, badge: summary.badge }
        : {
            kind: entry.point.icon ?? defaultPointIcon(entry.point.decode.kind),
            state: offline ? 'offline' : 'normal',
          },
      device: monitored.deviceOf(entry.equipment, entry.point.id),
    };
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
