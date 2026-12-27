import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { MeterKind } from '@/features/equipment';
import { useRevisionDraft } from '@/shared/lib';
import {
  billingUsageQuery,
  saveTariffSettings,
  tariffSettingsQuery,
  type TariffSettings,
} from '../api/analysis';
import { tariffPlansQuery } from '../api/tariff-rates';
import { currentMonth, dayText, monthName } from '../model/range-comparison';
import { usesOf } from '../model/tariffs';

type Edit = Partial<
  Pick<TariffSettings, 'billingId' | 'caliber' | 'shownPlanIds'>
>;

const unedited: Edit = {};

/** 電價或水費分析：計費設定（含工程區未儲存的修改）與計費表在某月份的用量，未指定月份為本月至今。 */
export function useTariff(kind: MeterKind, month?: string) {
  const client = useQueryClient();
  const settings = useQuery(tariffSettingsQuery(kind));
  const usage = useQuery({
    ...billingUsageQuery(kind, month),
    // 換月份時先保留原本的內容，版面不跳動
    placeholderData: keepPreviousData,
  });
  const rates = useQuery(tariffPlansQuery);
  const form = useRevisionDraft<Edit>({
    saved: unedited,
    save: (edit) => saveTariffSettings(kind, { ...settings.data!, ...edit }),
    reload: () =>
      Promise.all([
        client.invalidateQueries(tariffSettingsQuery(kind)),
        client.invalidateQueries(billingUsageQuery(kind)),
      ]),
    savedNotice: '已儲存。',
  });
  const failed = [settings, usage, rates].find((query) => query.isError);

  if (!settings.data || !usage.data || !rates.data)
    return {
      ready: false as const,
      error: failed?.error,
      retry: () =>
        void Promise.all([
          settings.refetch(),
          usage.refetch(),
          rates.refetch(),
        ]),
    };

  const saved = settings.data;
  const current = { ...saved, ...form.current };
  const uses = usesOf(usage.data.hours);
  const now = Date.parse(usage.data.to);
  // 以已讀到的資料為準，讀取新月份時不會標錯
  const shown = dayText(new Date(now)).slice(0, 7);
  const past = shown !== currentMonth();
  const plans = rates.data;
  return {
    ready: true as const,
    /** 方案的費率版本 */
    versionsOf: (planId: string) =>
      plans.find(({ id }) => id === planId)!.versions,
    settings: current,
    /** 目前試算所用的計費表 */
    billing: usage.data,
    /** 改選了計費表但尚未儲存，試算仍為原本的表 */
    billingChanged:
      !!form.current.billingId &&
      form.current.billingId !== saved.effectiveBillingId,
    uses,
    /** 沒有保存用量的小時數，未計入試算 */
    missingHours: usage.data.hours.filter((hour) => hour.usage === null).length,
    /** 試算的時刻：本月為現在，過去月份為月底 */
    now,
    past,
    periodName: past ? monthName(shown) : '本月至今',
    /** 過去月份完全沒有保存的用量 */
    empty: past && usage.data.hours.every((hour) => hour.usage === null),
    /** 換了月份，新資料還沒讀到 */
    switching: usage.isPlaceholderData,
    dirty: form.edited,
    saving: form.saving,
    notice: form.notice,
    problem: form.problem,
    change: (patch: Edit) => form.change({ ...form.current, ...patch }),
    save: form.submit,
  };
}
export type Tariff = Extract<ReturnType<typeof useTariff>, { ready: true }>;
