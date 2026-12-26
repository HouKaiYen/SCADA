import { dayStart } from '@/shared/lib';
import type { AlarmLevel } from '@/features/equipment';

/** 警報歷史的查詢條件；日期為本地日期，含起訖兩天。 */
export type AlarmHistoryFilter = {
  readonly level?: AlarmLevel;
  readonly subsystem?: string;
  readonly equipmentId?: string;
  readonly pointId?: string;
  readonly from?: string;
  readonly to?: string;
};

/** `GET /api/alarms` 的篩選參數。 */
export function alarmHistoryParams(filter: AlarmHistoryFilter) {
  const { from, to, pointId, ...rest } = filter;
  return {
    ...rest,
    ...(pointId && { pointId: [pointId] }),
    ...(from && { from: dayStart(from) }),
    ...(to && { to: dayStart(to, 1) }),
  };
}

/** 以相同條件匯出 CSV 的位址。 */
export function alarmExportUrl(filter: AlarmHistoryFilter) {
  const { pointId = [], ...rest } = alarmHistoryParams(filter);
  const query = new URLSearchParams({ state: 'all', format: 'csv', ...rest });
  for (const id of pointId) query.append('pointId', id);
  return `/api/alarms?${query}`;
}
