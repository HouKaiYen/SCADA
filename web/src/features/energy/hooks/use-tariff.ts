import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { MeterKind } from '@/features/equipment';
import { ConflictError, saveFailure } from '@/shared/api';
import {
  billingUsageQuery,
  saveTariffSettings,
  tariffSettingsQuery,
  type TariffSettings,
} from '../api/analysis';
import { tariffPlansQuery } from '../api/tariff-rates';
import type { HourUse } from '../model/tariffs';

type Edit = Partial<
  Pick<TariffSettings, 'billingId' | 'caliber' | 'shownPlanIds'>
>;

/** 電價或水費分析：計費設定（含工程區未儲存的修改）與計費表本月至今的用量。 */
export function useTariff(kind: MeterKind) {
  const client = useQueryClient();
  const settings = useQuery(tariffSettingsQuery(kind));
  const usage = useQuery(billingUsageQuery(kind));
  const rates = useQuery(tariffPlansQuery);
  const [draft, setDraft] = useState<Edit>();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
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
  const current = { ...saved, ...draft };
  // 只有功率沒有用量的小時仍保留，用來判斷超約
  const uses: HourUse[] = usage.data.hours.flatMap(
    ({ at, usage: value, maxKw }) =>
      value === null && maxKw === null
        ? []
        : [{ time: Date.parse(at), kwh: value ?? 0, kw: maxKw ?? undefined }],
  );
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
      !!draft?.billingId && draft.billingId !== saved.effectiveBillingId,
    uses,
    /** 沒有保存用量的小時數，未計入試算 */
    missingHours: usage.data.hours.filter((hour) => hour.usage === null).length,
    now: Date.parse(usage.data.to),
    dirty: draft !== undefined,
    saving,
    notice,
    problem,
    change(patch: Edit) {
      setDraft({ ...draft, ...patch });
      setNotice('');
      setProblem('');
    },
    async save() {
      setSaving(true);
      setProblem('');
      let keep = false;
      try {
        await saveTariffSettings(kind, current);
        setNotice('已儲存。');
      } catch (error) {
        setProblem(saveFailure(error));
        // 他人已修改時改顯示最新內容；其他原因保留輸入，修正後可再儲存
        keep = !(error instanceof ConflictError);
      }
      await Promise.all([
        client.invalidateQueries(tariffSettingsQuery(kind)),
        client.invalidateQueries(billingUsageQuery(kind)),
      ]);
      if (!keep) setDraft(undefined);
      setSaving(false);
    },
  };
}
export type Tariff = Extract<ReturnType<typeof useTariff>, { ready: true }>;
