import type {
  AlarmAcknowledgement,
  FloorDevice,
  FloorPoint,
  IconKind,
  IconState,
} from './types';

export type MarkerBadge =
  | { type: AlarmAcknowledgement | 'offline' }
  | { type: 'count'; value: number; tone: AlarmAcknowledgement | 'offline' }
  | null;

export type DeviceSummary = {
  icon: { kind: IconKind; state: IconState };
  frame?: AlarmAcknowledgement;
  badge: MarkerBadge;
  alarms: FloorPoint[];
  /** 離線的點位數，含可控制的點位 */
  offline: number;
};

export function pointIconState(point: FloorPoint): IconState {
  if (point.level === 'offline' || point.level === 'disabled') return 'offline';
  if (point.level === 'alarm') return point.state ?? 'fault';
  return point.state ?? 'normal';
}

function deviceIcon(device: FloorDevice): DeviceSummary['icon'] {
  const source =
    device.iconSource ??
    (device.points.length === 1 && device.primaryPointId === undefined
      ? 'point'
      : 'device');
  if (source === 'point') {
    const [point] = device.points;
    return { kind: point.kind, state: pointIconState(point) };
  }
  const run = device.points.find(({ id }) => id === device.primaryPointId);
  const state =
    run && run.level !== 'offline' && run.level !== 'disabled'
      ? (run.state ?? 'stopped')
      : 'stopped';
  return { kind: device.kind, state: device.iconState ?? state };
}

export function summarizeDevice(device: FloorDevice): DeviceSummary {
  const alarms = device.points.filter(({ level }) => level === 'alarm');
  const offline =
    device.points.filter(({ level }) => level === 'offline').length +
    (device.offlineControls ?? 0);
  const frame: AlarmAcknowledgement | undefined = alarms.length
    ? alarms.every(({ ack }) => ack === 'acknowledged')
      ? 'acknowledged'
      : 'unacknowledged'
    : undefined;
  const abnormal = alarms.length + offline;
  const badge: MarkerBadge =
    abnormal > 1
      ? { type: 'count', value: abnormal, tone: frame ?? 'offline' }
      : frame
        ? { type: frame }
        : offline
          ? { type: 'offline' }
          : null;
  return { icon: deviceIcon(device), frame, badge, alarms, offline };
}

export function cardPoints(device: FloorDevice) {
  if (!device.alarmOnly) return device.points;
  const alarms = device.points.filter(({ level }) => level === 'alarm');
  return alarms.length ? alarms : device.points;
}
