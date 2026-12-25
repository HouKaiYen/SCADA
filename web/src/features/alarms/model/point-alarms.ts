import type { AlarmLevel } from '@/features/equipment';
import type { Alarm } from '../api/alarm-source';
import { alarmLevels } from './alarm-rows';

/** 一個點位目前的警報狀態，取自伺服器仍在發生的警報事件。 */
export type PointAlarm = {
  /** 最高等級；事件都沒有分級時為 undefined */
  readonly level?: AlarmLevel;
  /** 尚未確認的事件識別碼；空的表示已確認 */
  readonly unacknowledged: readonly string[];
};

export const highestAlarmLevel = (
  levels: readonly (AlarmLevel | undefined)[],
): AlarmLevel | undefined =>
  alarmLevels.find((level) => levels.includes(level));

/** 依觸發點位彙整尚未復歸的警報事件；群組事件標示每個觸發的成員點位。 */
export function pointAlarms(
  alarms: readonly Alarm[],
): ReadonlyMap<string, PointAlarm> {
  const result = new Map<string, PointAlarm>();
  for (const alarm of alarms) {
    if (alarm.recoveredAt) continue;
    for (const pointId of alarm.pointIds) {
      const current = result.get(pointId);
      result.set(pointId, {
        level: highestAlarmLevel([current?.level, alarm.level]),
        unacknowledged: [
          ...(current?.unacknowledged ?? []),
          ...(alarm.acknowledgedAt ? [] : [alarm.id]),
        ],
      });
    }
  }
  return result;
}
