import { createElement } from 'react';
import { ControlSummary } from '@/features/control-history/ControlSummary';
import { useState } from 'react';
import {
  summarizeDevice,
  type FloorDevice,
  type StatusMarkerProps,
} from '@/shared/floor-plan';
import { groupIcon, highestLevel } from '@/features/alarms';
import type { AlarmRow } from '@/features/alarms';
import { groupStatus } from '@/features/alarms';
import { pointMarker } from '@/features/graphics';
import { useMonitoredDevices } from '@/features/graphics';
import { defaultPointIcon, displayValue } from '@/features/equipment';
import {
  rowState,
  triggerValue,
  type BoardContext,
  type BoardEntry,
} from './board-context';
import type { TileTone } from './BoardTile';
import { boardStatusText } from './point-board';

export type TileView = {
  readonly status: string;
  readonly tone: TileTone;
  /** 正在發生的警報 */
  readonly active: readonly AlarmRow[];
  readonly marker: StatusMarkerProps;
  /** 卡片模式的設備卡片；群組沒有 */
  readonly device?: FloorDevice;
};

/** 點位總表的狀態、標記與確認；監控與工程預覽共用。 */
export function useBoardView(context: BoardContext) {
  const monitored = useMonitoredDevices(context.data, {
    controlSummary: (pointId, arming) =>
      createElement(ControlSummary, { pointId, arming }),
  });
  const { sim, simulate } = monitored;
  const [acknowledged, setAcknowledged] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const stateOf = (row: AlarmRow) => rowState(row, context.data, sim);
  const pendingOf = (rows: readonly AlarmRow[]) =>
    rows.some(({ key }) => !acknowledged.has(key));

  function view(entry: BoardEntry): TileView {
    if (entry.kind === 'group') {
      const status = groupStatus(entry.alarms, stateOf);
      const active = status.state === 'active';
      const frame = active
        ? pendingOf(status.active)
          ? 'unacknowledged'
          : 'acknowledged'
        : undefined;
      return {
        status: boardStatusText(status),
        tone: active
          ? entry.group.level
          : status.state === 'incomplete'
            ? 'offline'
            : 'normal',
        active: status.active,
        marker: {
          kind: groupIcon(entry.group),
          state: active
            ? 'fault'
            : status.state === 'incomplete'
              ? 'offline'
              : 'normal',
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
    const active = entry.alarms.filter((row) => stateOf(row) === 'active');
    const tone: TileTone = active.length ? highestLevel(active) : 'normal';
    if (entry.kind === 'equipment') {
      const device = monitored.deviceOf(entry.equipment);
      const summary = summarizeDevice(device);
      const run = context.data.points.find(
        ({ id }) => id === entry.equipment.runPointId,
      );
      return {
        status: active.length
          ? `${active.length} 則警報`
          : summary.offline.length
            ? '有點位離線'
            : run
              ? displayValue(run, monitored.valueOf(run))
              : '正常',
        tone: tone === 'normal' && summary.offline.length ? 'offline' : tone,
        active,
        marker: { ...summary.icon, frame: summary.frame, badge: summary.badge },
        device,
      };
    }
    const offline = monitored.isOffline(entry.point);
    const single = pointMarker(
      monitored.deviceOf(entry.equipment),
      entry.point.id,
    );
    // 可控制的點位不在卡片的點位中，標記改用點位的圖示
    const summary = single && summarizeDevice(single);
    return {
      status: offline
        ? '離線'
        : displayValue(entry.point, monitored.valueOf(entry.point)),
      tone: tone === 'normal' && offline ? 'offline' : tone,
      active,
      marker: summary
        ? { ...summary.icon, frame: summary.frame, badge: summary.badge }
        : {
            kind: entry.point.icon ?? defaultPointIcon(entry.point.decode.kind),
            state: offline ? 'offline' : 'normal',
          },
      device: monitored.deviceOf(entry.equipment, entry.point.id),
    };
  }

  /** 確認後停止提示；平面圖上的同一點位也一併確認 */
  function acknowledge(rows: readonly AlarmRow[]) {
    setAcknowledged(
      (current) => new Set([...current, ...rows.map(({ key }) => key)]),
    );
    for (const { point } of rows) monitored.acknowledgePoint(point.id);
  }

  /** 預覽用：模擬這則警報發生或恢復；恢復後再次發生需重新確認 */
  function toggleAlarm(row: AlarmRow) {
    const { [row.point.id]: current, ...rest } = sim;
    if (current) {
      simulate(rest);
      setAcknowledged(
        (keys) => new Set([...keys].filter((key) => key !== row.key)),
      );
    } else simulate({ ...sim, [row.point.id]: { value: triggerValue(row) } });
  }

  function resetAll() {
    simulate({});
    setAcknowledged(new Set());
  }

  return {
    view,
    stateOf,
    isPending: (entry: BoardEntry) => pendingOf(view(entry).active),
    isSimulated: (row: AlarmRow) => !!sim[row.point.id],
    hasSimulation: Object.keys(sim).length > 0,
    acknowledge,
    acknowledgeDevice: monitored.acknowledge,
    toggleAlarm,
    resetAll,
  };
}
