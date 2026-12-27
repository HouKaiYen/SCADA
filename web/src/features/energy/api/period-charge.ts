import type { QueryClient } from '@tanstack/react-query';
import type { MeterKind } from '@/features/equipment';
import { monthlyCharge, planLabel, shownPlans } from '../model/monthly-charge';
import { usesOf } from '../model/tariffs';
import { billingUsageQuery, tariffSettingsQuery } from './analysis';
import { demandSettingsQuery } from './demand-shedding';
import { tariffPlansQuery } from './tariff-rates';

export type PeriodCharge = {
  readonly planName: string;
  readonly total: number;
  /** 有用量、計入試算的月數 */
  readonly months: number;
  /** 電費沒有契約容量，依容量計收的部分未計入 */
  readonly withoutContract: boolean;
};

/**
 * 計費表在各月份（YYYY-MM）的電費或水費試算合計，方案與能源管理頁預設顯示的相同。
 * 沒有計費表，或所有月份都沒有用量時為 null。
 */
export async function loadPeriodCharge(
  client: QueryClient,
  kind: MeterKind,
  months: readonly string[],
): Promise<PeriodCharge | null> {
  const settings = await client.fetchQuery(tariffSettingsQuery(kind));
  if (settings.effectiveBillingId === null) return null;
  const [rates, demand, usages] = await Promise.all([
    client.fetchQuery(tariffPlansQuery),
    kind === 'electric' ? client.fetchQuery(demandSettingsQuery) : null,
    Promise.all(
      months.map((month) => client.fetchQuery(billingUsageQuery(kind, month))),
    ),
  ]);
  const plan = shownPlans(kind, settings.shownPlanIds)[0]!;
  const { versions } = rates.find(({ id }) => id === plan.id)!;
  const terms = {
    contractKw: demand?.contractKw,
    caliber: settings.caliber,
  };
  const charges = usages
    .filter(({ hours }) => hours.some(({ usage }) => usage !== null))
    .map(({ hours, to }) =>
      monthlyCharge(
        kind,
        plan.id,
        versions,
        usesOf(hours),
        terms,
        Date.parse(to),
      ),
    );
  if (charges.length === 0) return null;
  return {
    planName: planLabel(plan),
    total: charges.reduce((sum, charge) => sum + charge, 0),
    months: charges.length,
    withoutContract: kind === 'electric' && terms.contractKw == null,
  };
}
