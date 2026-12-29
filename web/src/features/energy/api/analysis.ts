import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';
import type { MeterKind } from '@/features/equipment';
import type { MeterUsage } from '../model/energy-analysis';
import type { UsageRange } from '../model/meter-history';
import type { PeriodUsage, Segment } from '../model/range-comparison';

/** 比較對象與總表，跟著登入帳號保存；subjectIds 為 null 表示尚未選過。 */
export type Comparison = {
  readonly subjectIds: readonly string[] | null;
  readonly totalId: string | null;
};

/** 計費表、水表口徑與要在能源管理顯示的方案。 */
export type TariffSettings = {
  readonly revision: number;
  readonly billingId: string | null;
  /** 實際採用的計費表；未指定時為預設 */
  readonly effectiveBillingId: string | null;
  readonly caliber: number | null;
  readonly shownPlanIds: readonly string[];
};

export type BillingUsage = {
  readonly billingId: string | null;
  readonly name: string | null;
  readonly to: string;
  /** 本月至今的逐時用量；沒有保存資料的小時 usage 為 null */
  readonly hours: readonly {
    readonly at: string;
    readonly usage: number | null;
    /** 該小時內最高的 15 分鐘平均功率 */
    readonly maxKw: number | null;
  }[];
  /** 本月最高的 15 分鐘平均功率與該段開始時間；水表或沒有功率資料時為 null */
  readonly maxDemand: { readonly at: string; readonly kw: number } | null;
};

/** 即時值的更新週期（秒）。 */
export const liveRefreshSec = 1;

/** 各表的即時值、期間用量與基準期用量；虛擬電表在前，實體表依卡片順序。 */
export const meterUsagesQuery = (
  kind: MeterKind,
  range: UsageRange,
  live: boolean,
  dates?: { readonly from: string; readonly to: string },
) =>
  queryOptions({
    queryKey: ['meter-usages', kind, range, dates?.from, dates?.to],
    queryFn: async () => {
      const body: unknown = await send(
        api.GET('/api/meter-usages', {
          params: {
            query: {
              kind,
              ...(dates ? { from: dates.from, to: dates.to } : { range }),
            },
          },
        }),
      );
      return (body as { items: MeterUsage[] }).items;
    },
    refetchInterval: live ? liveRefreshSec * 1000 : 60_000,
    placeholderData: keepPreviousData,
  });

export const comparisonQuery = (kind: MeterKind) =>
  queryOptions({
    queryKey: ['meter-comparison', kind],
    queryFn: async () => {
      const body: unknown = await send(
        api.GET('/api/meter-comparisons/{kind}', {
          params: { path: { kind } },
        }),
      );
      return body as Comparison;
    },
  });

export const saveComparison = (
  kind: MeterKind,
  { subjectIds, totalId }: Comparison,
) =>
  send(
    api.PUT('/api/meter-comparisons/{kind}', {
      params: { path: { kind } },
      body: { subjectIds: [...(subjectIds ?? [])], totalId },
    }),
  );

export const tariffSettingsQuery = (kind: MeterKind) =>
  queryOptions({
    queryKey: ['tariff-settings', kind],
    queryFn: async () => {
      const body: unknown = await send(
        api.GET('/api/tariff-settings/{kind}', { params: { path: { kind } } }),
      );
      return body as TariffSettings;
    },
  });

export const saveTariffSettings = (
  kind: MeterKind,
  { revision, billingId, caliber, shownPlanIds }: TariffSettings,
) =>
  send(
    api.PUT('/api/tariff-settings/{kind}', {
      params: { path: { kind } },
      body: { revision, billingId, caliber, shownPlanIds: [...shownPlanIds] },
    }),
  );

/** 勾選的表在一段日期（起訖日都包含）的用量。 */
export const periodUsageQuery = (
  kind: MeterKind,
  { from, to }: Pick<Segment, 'from' | 'to'>,
  ids: readonly string[],
) =>
  queryOptions({
    queryKey: ['meter-period-usages', kind, from, to, ids],
    queryFn: async () => {
      const body: unknown = await send(
        api.GET('/api/meter-period-usages', {
          params: { query: { kind, from, to, id: [...ids] } },
        }),
      );
      return (body as { items: PeriodUsage[] }).items;
    },
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
  });

/** 計費表的逐時用量，未指定月份（YYYY-MM）為本月至今；電費以小時計算，每分鐘更新即可。 */
export const billingUsageQuery = (
  kind: MeterKind,
  month?: string,
  /** 改看其他表；未指定為計費表 */
  meterId?: string,
) =>
  queryOptions({
    queryKey: ['billing-usages', kind, ...(month ? [month, meterId] : [])],
    queryFn: async () => {
      const body: unknown = await send(
        api.GET('/api/billing-usages/{kind}', {
          params: { path: { kind }, query: { month, meterId } },
        }),
      );
      return body as BillingUsage;
    },
    refetchInterval: 60_000,
  });
