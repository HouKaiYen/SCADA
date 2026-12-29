import type { MeterKind } from '@/features/equipment';
import type { RateVersion } from './rate-periods';
import { billOf, plans, type HourUse } from './tariffs';
import { waterBillOf, waterPlans } from './water-tariffs';

export type ChargePlan = {
  readonly id: string;
  readonly name: string;
  /** 水費方案的供水單位 */
  readonly group?: string;
};

export const planLabel = ({ name, group }: ChargePlan) =>
  group ? `${group} ${name}` : name;

/** 設定為要顯示的方案；都沒有選時列出全部。 */
export function shownPlans(kind: MeterKind, shownPlanIds: readonly string[]) {
  const all: readonly ChargePlan[] = kind === 'electric' ? plans : waterPlans;
  const shown = all.filter(({ id }) => shownPlanIds.includes(id));
  return shown.length ? shown : all;
}

/** 以指定方案試算一個月的電費或水費；now 為試算的時刻，過去月份為月底。 */
export function monthlyCharge(
  kind: MeterKind,
  planId: string,
  versions: readonly RateVersion[],
  uses: readonly HourUse[],
  terms: {
    readonly contractKw: number | null | undefined;
    readonly caliber: number | null;
  },
  now: number,
) {
  return kind === 'electric'
    ? billOf(
        plans.find(({ id }) => id === planId)!,
        versions,
        uses,
        terms.contractKw ?? undefined,
        now,
      ).total
    : waterBillOf(
        waterPlans.find(({ id }) => id === planId)!,
        versions,
        uses,
        terms.caliber ?? 50,
        now,
      ).total;
}
