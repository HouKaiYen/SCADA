import type { AlarmLevel } from '@/features/equipment';
import { api, send } from '@/shared/api';
import {
  alarmHistoryParams,
  type AlarmHistoryFilter,
} from '../model/alarm-history';

/** 清單上的一則警報（`GET /api/alarms` 的事件快照）。 */
export type Alarm = {
  readonly id: string;
  /** 沒有分級的規則為 undefined */
  readonly level?: AlarmLevel;
  readonly title: string;
  /** 子系統／頁面／設備 */
  readonly location: string;
  readonly subsystemId: string;
  /** ISO 時間 */
  readonly raisedAt: string;
  readonly recoveredAt?: string;
  readonly acknowledgedAt?: string;
  readonly acknowledgedBy?: string;
  /** 跳轉目標；沒有目標時不提供 */
  readonly href?: string;
  /** 由連動規則產生時的規則名稱；後端尚未提供時沒有 */
  readonly rule?: string;
  /** 觸發過這次事件的點位 */
  readonly pointIds: readonly string[];
};

type AlarmBody = {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly level: AlarmLevel | null;
  readonly alarmText: string | null;
  readonly subsystemId: string | null;
  readonly subsystemName: string | null;
  readonly pageName: string | null;
  readonly equipmentName: string | null;
  readonly raisedAt: string;
  readonly recoveredAt: string | null;
  readonly acknowledgedAt: string | null;
  readonly acknowledgedBy: string | null;
  readonly href: string | null;
  readonly triggeredPointIds?: readonly string[];
};

const toAlarm = (body: AlarmBody): Alarm => ({
  id: body.id,
  level: body.level ?? undefined,
  title: body.alarmText ?? body.name,
  location: [body.subsystemName, body.pageName, body.equipmentName]
    .filter(Boolean)
    .join('／'),
  subsystemId: body.subsystemId ?? body.category,
  raisedAt: body.raisedAt,
  recoveredAt: body.recoveredAt ?? undefined,
  acknowledgedAt: body.acknowledgedAt ?? undefined,
  acknowledgedBy: body.acknowledgedBy ?? undefined,
  href: body.href ?? undefined,
  pointIds: body.triggeredPointIds ?? [],
});

/** active：仍在觸發或未確認（依發生時間由新到舊）；all：歷史，最近 100 筆。 */
export async function loadAlarms(
  state: 'active' | 'all',
  client: typeof api = api,
): Promise<readonly Alarm[]> {
  const body = (await send(
    client.GET('/api/alarms', { params: { query: { state } } }),
  )) as unknown as readonly AlarmBody[];
  return body.map(toAlarm).sort((a, b) => b.raisedAt.localeCompare(a.raisedAt));
}

/** 每次載入的警報歷史筆數。 */
export const historyPageSize = 100;

/** 依條件查詢警報歷史，新的在前；offset 為略過的筆數。 */
export async function loadAlarmHistory(
  filter: AlarmHistoryFilter,
  offset: number,
  client: typeof api = api,
): Promise<readonly Alarm[]> {
  const body = (await send(
    client.GET('/api/alarms', {
      params: {
        query: {
          state: 'all',
          ...alarmHistoryParams(filter),
          limit: historyPageSize,
          offset,
        },
      },
    }),
  )) as unknown as readonly AlarmBody[];
  return body.map(toAlarm);
}

export async function acknowledgeAlarm(id: string, client: typeof api = api) {
  await send(
    client.PUT('/api/alarms/{id}/acknowledgement', {
      params: { path: { id } },
    }),
  );
}
