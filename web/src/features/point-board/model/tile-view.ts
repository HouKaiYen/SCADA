import {
  summarizeDevice,
  type FloorDevice,
  type StatusMarkerProps,
} from '@/shared/floor-plan';
import { groupIcon, groupStatus, type AlarmRow } from '@/features/alarms';
import {
  defaultPointIcon,
  displayValue,
  type Point,
} from '@/features/equipment';
import { pointMarker } from '@/features/graphics';
import type { BoardEntry } from './board-context';
import { boardStatusText } from './point-board';

/** 格子的狀態色調：正常、離線或警報等級。 */
export type TileTone = 'normal' | 'offline' | '重大' | '一般' | '提示';

/** 一格的顯示內容：狀態文字、色調、發生中的警報、標記與設備卡片。 */
export type TileView = {
  readonly status: string;
  readonly tone: TileTone;
  /** 尚未確認的警報事件；工程預覽為發生中的警報列 */
  readonly pending: readonly string[];
  readonly marker: StatusMarkerProps;
  /** 卡片模式的設備卡片；群組沒有 */
  readonly device?: FloorDevice;
};

/** 一格發生中的警報。 */
export type TileAlarms = {
  readonly count: number;
  readonly level?: '重大' | '一般' | '提示';
  readonly pending: readonly string[];
};

const alarmTone = ({ count, level }: TileAlarms): TileTone =>
  count ? (level ?? '一般') : 'normal';

export function groupTile(
  entry: Extract<BoardEntry, { kind: 'group' }>,
  stateOf: (row: AlarmRow) => ReturnType<Parameters<typeof groupStatus>[1]>,
  { level, pending }: TileAlarms,
): TileView {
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

export function equipmentTile({
  alarms,
  device,
  points,
  runPointId,
  valueOf,
}: {
  alarms: TileAlarms;
  device: FloorDevice;
  points: readonly Point[];
  runPointId?: string;
  valueOf: (point: Point) => number | string;
}): TileView {
  const { count, pending } = alarms;
  const tone = alarmTone(alarms);
  const summary = summarizeDevice(device);
  const empty = points.length === 0;
  const run = points.find(({ id }) => id === runPointId);
  return {
    status: count
      ? `${count} 則警報`
      : empty
        ? '無點位'
        : summary.offline
          ? '有點位離線'
          : run
            ? displayValue(run, valueOf(run))
            : '正常',
    tone: tone === 'normal' && (empty || summary.offline) ? 'offline' : tone,
    pending,
    marker: { ...summary.icon, frame: summary.frame, badge: summary.badge },
    device,
  };
}

export function pointTile({
  alarms,
  point,
  offline,
  disabled,
  value,
  own,
  device,
}: {
  alarms: TileAlarms;
  point: Point;
  offline: boolean;
  disabled: boolean;
  value: number | string;
  /** 所屬設備的全部點位，用來取得點位在卡片上的標記 */
  own: FloorDevice;
  /** 只含這個點位的設備卡片 */
  device: FloorDevice;
}): TileView {
  const tone = alarmTone(alarms);
  const single = pointMarker(own, point.id);
  // 可控制的點位不在卡片的點位中，標記改用點位的圖示
  const summary = single && summarizeDevice(single);
  return {
    status: disabled ? '已停用' : offline ? '離線' : displayValue(point, value),
    tone: tone === 'normal' && offline ? 'offline' : tone,
    pending: alarms.pending,
    marker: summary
      ? { ...summary.icon, frame: summary.frame, badge: summary.badge }
      : {
          kind: point.icon ?? defaultPointIcon(point.decode.kind),
          state: offline ? 'offline' : 'normal',
        },
    device,
  };
}
