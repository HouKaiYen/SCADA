import {
  dayNames,
  daysText,
  targetValid,
  valueText,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import type {
  ScheduleDefinition,
  ScheduleEntry,
  ScheduleTarget,
} from './schedule';

export const targetLabel = (
  catalog: ControlTargetCatalog,
  target: ScheduleTarget,
) =>
  `${catalog.point(target.pointId)?.label ?? '已刪除的點位'}${target.arming ? ' 警報開關' : ''}${
    targetValid(catalog, target.pointId, target.arming) ? '' : '（對象無效）'
  }`;

/** 時間列依執行先後排列，隔天的排在後面，例如「18:00、隔天 05:00」。 */
const entryTimes = (definition: ScheduleDefinition) =>
  [...definition.entries]
    .sort(
      (a, b) =>
        Number(a.nextDay ?? false) - Number(b.nextDay ?? false) ||
        a.time.localeCompare(b.time),
    )
    .map(({ time, nextDay }) => (nextDay ? `隔天 ${time}` : time))
    .join('、');

/** 時間表一行摘要，例如「週一至週五 18:00、23:00」。 */
export function scheduleText(definition: ScheduleDefinition) {
  const when =
    definition.mode === 'weekly'
      ? daysText(definition.days)
      : (definition.date ?? '未選日期');
  return `${when} ${entryTimes(definition)}`;
}

/** 一個時間列的動作，例如「公共照明－迴路 1 開關：開」。 */
export const entryText = (
  catalog: ControlTargetCatalog,
  definition: ScheduleDefinition,
  entry: ScheduleEntry,
) =>
  definition.targets
    .flatMap((target, index) => {
      const value = entry.values[index] ?? null;
      if (value === null) return [];
      return [
        `${targetLabel(catalog, target)}：${valueText(catalog, target.pointId, value, target.arming)}`,
      ];
    })
    .join('、');

export const weekdayText = (date: Date) =>
  `${date.getMonth() + 1}/${date.getDate()}（${dayNames[date.getDay()]}）${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
