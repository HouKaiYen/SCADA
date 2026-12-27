import type { Point, AlarmLevel } from './equipment';
import { multiStates } from './point-decoding';

export function alarmSummary(point: Point) {
  const { alarm } = point;
  if (!alarm.enabled) return '';
  const states = multiStates(point);
  if (states)
    return states
      .flatMap((row) => (row.level ? [`${row.level}｜${row.text}`] : []))
      .join('、');
  const when =
    alarm.condition === 'on'
      ? point.onText || '1'
      : alarm.condition === 'off'
        ? point.offText || '0'
        : alarm.condition === 'code'
          ? `代碼 ${alarm.threshold}（${point.decode.kind === 'codeMap' ? (point.decode.codes.find((c) => c.code === alarm.threshold)?.text ?? '') : ''}）`
          : `${alarm.condition === 'low' ? '低於' : '高於'} ${alarm.threshold}${point.unit}`;
  return `${alarm.level}｜${when}｜${alarm.text}`;
}

const severity: readonly AlarmLevel[] = ['重大', '一般', '提示'];

/** 點位警報等級；雙位元組合取各組合中最高的等級，沒有設定等級時回傳 undefined。 */
export function alarmLevelOf(point: Point): AlarmLevel | undefined {
  if (!point.alarm.enabled) return undefined;
  const states = multiStates(point);
  if (!states) return point.alarm.level;
  const set = new Set(states.map((row) => row.level));
  return severity.find((level) => set.has(level));
}
