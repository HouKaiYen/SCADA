import type { Catalog } from '@/features/automation/rule-catalog';
import type { Schedule } from './schedule-store';

export type ScheduleFilter = {
  readonly subsystemId?: string;
  readonly floorId?: string;
};

const pointsOf = (catalog: Catalog, schedule: Schedule) =>
  (schedule.published ?? schedule.draft).targets.flatMap((target) => {
    const point = catalog.point(target.pointId);
    return point ? [point] : [];
  });

/** 控制對象有任一個屬於所選子系統與頁面的排程。 */
export function filterSchedules(
  catalog: Catalog,
  schedules: readonly Schedule[],
  filter: ScheduleFilter,
): Schedule[] {
  return schedules.filter(
    (schedule) =>
      pointsOf(catalog, schedule).some(
        (point) =>
          (!filter.subsystemId || point.subsystemId === filter.subsystemId) &&
          (!filter.floorId || point.floorId === filter.floorId),
      ) ||
      (!filter.subsystemId && !filter.floorId),
  );
}

/** 篩選選項：只列出排程有用到的子系統與頁面。 */
export function filterOptions(
  catalog: Catalog,
  schedules: readonly Schedule[],
) {
  const points = schedules.flatMap((schedule) => pointsOf(catalog, schedule));
  return {
    subsystems: [...new Set(points.map(({ subsystemId }) => subsystemId))],
    floors: [...new Set(points.map(({ floorId }) => floorId))],
  };
}
