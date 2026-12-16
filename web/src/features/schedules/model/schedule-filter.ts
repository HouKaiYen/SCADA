import type { ControlTargetCatalog } from '@/features/control-targets';
import type { Schedule } from '../api/schedule-store';

export type ScheduleFilter = {
  readonly subsystemId?: string;
  readonly pageId?: string;
};

const pointsOf = (catalog: ControlTargetCatalog, schedule: Schedule) =>
  (schedule.published ?? schedule.draft).targets.flatMap((target) => {
    const point = catalog.point(target.pointId);
    return point ? [point] : [];
  });

/** 控制對象有任一個屬於所選子系統與頁面的排程。 */
export function filterSchedules(
  catalog: ControlTargetCatalog,
  schedules: readonly Schedule[],
  filter: ScheduleFilter,
): Schedule[] {
  return schedules.filter(
    (schedule) =>
      pointsOf(catalog, schedule).some(
        (point) =>
          (!filter.subsystemId || point.subsystemId === filter.subsystemId) &&
          (!filter.pageId || point.pageId === filter.pageId),
      ) ||
      (!filter.subsystemId && !filter.pageId),
  );
}

/** 篩選選項：只列出排程有用到的子系統與頁面。 */
export function filterOptions(
  catalog: ControlTargetCatalog,
  schedules: readonly Schedule[],
) {
  const points = schedules.flatMap((schedule) => pointsOf(catalog, schedule));
  return {
    subsystems: [...new Set(points.map(({ subsystemId }) => subsystemId))],
    pages: [...new Set(points.map(({ pageId }) => pageId))],
  };
}
