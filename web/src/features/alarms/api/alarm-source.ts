import type { AlarmLevel } from '@/features/equipment';
import { api, send } from '@/shared/api';
import type { AlarmCounts } from '../model/alarm-counts';
import {
  alarmHistoryParams,
  type AlarmHistoryFilter,
} from '../model/alarm-history';
import {
  collectRecords,
  exportRange,
  type ExportContext,
} from '@/features/record-export';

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
  readonly rule?: string | null;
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
  rule: body.rule ?? undefined,
});

/** 最近發生的一則警報，包含已結束的。 */
export async function loadLatestAlarm(
  client: typeof api = api,
): Promise<Alarm | null> {
  const body = (await send(
    client.GET('/api/alarms', {
      params: { query: { state: 'all', limit: 1 } },
    }),
  )) as unknown as readonly AlarmBody[];
  return body[0] ? toAlarm(body[0]) : null;
}

/** 即時警報的範圍；未指定表示不限。 */
export type AlarmScope = {
  readonly subsystem?: string;
  readonly level?: AlarmLevel;
};

/** 每次讀取的即時警報則數，與伺服器預設相同。 */
export const liveBatchSize = 100;

/**
 * 仍在觸發或未確認的警報，等級高者在前、同等級較早發生者在前；`after` 為上一批最後一則。
 * `order: 'newest'` 改為最新發生的在前。
 */
export async function loadLiveAlarms(
  query: AlarmScope & {
    readonly acknowledged?: boolean;
    readonly recovered?: boolean;
    readonly pointId?: string[];
    readonly after?: string;
    readonly order?: 'newest';
    readonly limit?: number;
  } = {},
  client: typeof api = api,
): Promise<readonly Alarm[]> {
  const body = (await send(
    client.GET('/api/alarms', {
      params: { query: { state: 'active', ...query } },
    }),
  )) as unknown as readonly AlarmBody[];
  return body.map(toAlarm);
}

export async function loadAlarmCounts(
  scope: AlarmScope = {},
  client: typeof api = api,
): Promise<AlarmCounts> {
  return (await send(
    client.GET('/api/alarm-counts', { params: { query: scope } }),
  )) as unknown as AlarmCounts;
}

/** 確認範圍內截至 `through` 發生的全部未確認警報，回傳確認的則數。 */
export async function acknowledgeAlarms(
  scope: AlarmScope,
  through: string,
  client: typeof api = api,
): Promise<number> {
  const { subsystem = null, level = null } = scope;
  const { acknowledged } = await send(
    client.POST('/api/alarm-acknowledgements', {
      body: { subsystem, level, through },
    }),
  );
  return Number(acknowledged);
}

/** 每次載入的警報歷史筆數。 */
export const historyPageSize = 100;

/** 匯出用的警報：另含發生當下的位置、點位與觸發值。 */
export type AlarmDetail = Alarm & {
  readonly subsystemName?: string;
  readonly pageName?: string;
  readonly equipmentName?: string;
  readonly pointId?: string;
  readonly pointName?: string;
  readonly stateText?: string;
  readonly triggerValue?: number;
};

type AlarmDetailBody = AlarmBody & {
  readonly pointId?: string | null;
  readonly pointName?: string | null;
  readonly stateText?: string | null;
  readonly triggerValue?: number | null;
};

const toDetail = (body: AlarmDetailBody): AlarmDetail => ({
  ...toAlarm(body),
  subsystemName: body.subsystemName ?? undefined,
  pageName: body.pageName ?? undefined,
  equipmentName: body.equipmentName ?? undefined,
  pointId: body.pointId ?? undefined,
  pointName: body.pointName ?? undefined,
  stateText: body.stateText ?? undefined,
  triggerValue: body.triggerValue ?? undefined,
});

/** 匯出每批讀取的則數（伺服器上限）。 */
const exportPageSize = 1000;

/** 匯出用：依目前條件讀到最舊的一則，只含按下匯出前發生的警報。 */
export async function loadAllAlarmHistory(
  filter: AlarmHistoryFilter,
  { at, signal, onProgress }: ExportContext,
) {
  const params = alarmHistoryParams(filter);
  const range = exportRange(at, params.from, params.to);
  if (range.empty) return [];
  return collectRecords<AlarmDetail, number>({
    load: async (offset = 0) => {
      const body = (await send(
        api.GET('/api/alarms', {
          params: {
            query: {
              state: 'all',
              ...params,
              to: range.to,
              limit: exportPageSize,
              offset,
            },
          },
          signal,
        }),
      )) as unknown as readonly AlarmDetailBody[];
      return {
        items: body.map(toDetail),
        next: body.length < exportPageSize ? null : offset + exportPageSize,
      };
    },
    // 讀取期間若有新寫入的警報，相鄰批次會重疊
    key: (alarm) => alarm.id,
    signal,
    onProgress,
  });
}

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
