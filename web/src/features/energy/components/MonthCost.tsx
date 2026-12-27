import { useQueries, useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { sessionQuery } from '@/features/auth';
import type { MeterKind } from '@/features/equipment';
import { KeepContent, LoadError, LoadingBlock } from '@/shared/ui';
import { MonthField } from '@/shared/date-fields';
import { billingUsageQuery, type BillingUsage } from '../api/analysis';
import { demandSettingsQuery } from '../api/demand-shedding';
import { useTariff } from '../hooks/use-tariff';
import { units, type Subject } from '../model/energy-analysis';
import { comparedDays, costGap, monthCost } from '../model/month-cost';
import { monthlyCharge, planLabel, shownPlans } from '../model/monthly-charge';
import {
  change,
  dayText,
  monthName,
  shiftMonth,
} from '../model/range-comparison';
import { AnalysisSplit } from './AnalysisSplit';
import { ChangeText } from './ChangeText';
import { money } from './TariffParts';

/** 電費或水費：任選一個月，與上個月、去年同月或指定的月份比較。 */
export function MonthCost({
  kind,
  subjects,
  mode,
}: {
  kind: MeterKind;
  /** 左側最上方的比較內容切換 */
  mode: ReactNode;
  /** 可以計算費用的表，包含總表與虛擬電表 */
  subjects: readonly Subject[];
}) {
  const [meterId, setMeterId] = useState<string>();
  const [now] = useState(() => Date.now());
  const tariff = useTariff(kind);
  const { data: session } = useQuery(sessionQuery);
  const demand = useQuery({
    ...demandSettingsQuery,
    enabled: !!session && kind === 'electric',
  });
  const today = dayText(new Date(now));
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [other, setOther] = useState(() => shiftMonth(thisMonth, -1));
  const [chosen, setChosen] = useState<string>();
  const what = kind === 'electric' ? '電費' : '水費';
  const valid = !!month && !!other && month <= thisMonth && other <= thisMonth;
  const usages = useQueries({
    queries: [month, other].map((value) => ({
      ...billingUsageQuery(kind, value, meterId),
      enabled: valid,
    })),
  });
  if (!tariff.ready)
    return (
      <AnalysisSplit side={mode}>
        {tariff.error ? (
          <LoadError what={what} error={tariff.error} onRetry={tariff.retry} />
        ) : (
          <LoadingBlock what={what} minHeight={160} />
        )}
      </AnalysisSplit>
    );

  const options = shownPlans(kind, tariff.settings.shownPlanIds);
  const planId = chosen ?? options[0]!.id;
  // 其中一個月還沒過完時，兩邊只算相同的天數
  const days = comparedDays(month, other, today);

  /** 沒有保存用量的月份無法計算。 */
  const costOf = (value: string, usage: BillingUsage) =>
    monthCost(value, days, usage.hours, now, (uses, until) =>
      monthlyCharge(
        kind,
        planId,
        tariff.versionsOf(planId),
        uses,
        {
          contractKw: demand.data?.contractKw,
          caliber: tariff.settings.caliber,
        },
        until,
      ),
    );
  const [first, second] = usages;
  const failed = usages.find((query) => query.isError);
  const current = first!.data && costOf(month, first!.data);
  const base = second!.data && costOf(other, second!.data);
  const unit = units[kind].amount;
  const billingId = tariff.billing.billingId;

  return (
    <AnalysisSplit
      side={
        <>
          {mode}
          <section aria-label="比較月份">
            <label className="analysis__field">
              對象
              <select
                aria-label="計算費用的表"
                value={meterId ?? billingId ?? ''}
                onChange={(event) =>
                  setMeterId(
                    event.target.value === billingId
                      ? undefined
                      : event.target.value,
                  )
                }
              >
                {!billingId && <option value="">未設定計費表</option>}
                {subjects.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                    {id === billingId && '（計費表）'}
                  </option>
                ))}
              </select>
            </label>
            <label className="analysis__field">
              月份
              <MonthField value={month} max={thisMonth} onChange={setMonth} />
            </label>
            <label className="analysis__field">
              對照月份
              <MonthField value={other} max={thisMonth} onChange={setOther} />
            </label>
            <div className="ranges__presets">
              <button
                type="button"
                disabled={!month}
                onClick={() => setOther(shiftMonth(month, -1))}
              >
                上個月
              </button>
              <button
                type="button"
                disabled={!month}
                onClick={() => setOther(shiftMonth(month, -12))}
              >
                去年同月
              </button>
            </div>
            <label className="analysis__field">
              計價方式
              <select
                value={planId}
                onChange={(event) => setChosen(event.target.value)}
              >
                {options.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {planLabel(plan)}
                  </option>
                ))}
              </select>
            </label>
          </section>
        </>
      }
    >
      <section className="panel" aria-label={`${what}比較`}>
        <h3>{what}月份比較</h3>
        {!valid ? (
          <p className="field-error">請選擇兩個不晚於本月的月份。</p>
        ) : failed ? (
          <LoadError
            what={what}
            error={failed.error}
            onRetry={() => usages.forEach((query) => void query.refetch())}
          />
        ) : (
          <KeepContent
            loading={!first!.data || !second!.data}
            placeholder={<LoadingBlock what={what} minHeight={120} />}
          >
            <table className="analysis__table" aria-label={`${what}月份比較`}>
              <thead>
                <tr>
                  <th>項目</th>
                  <th>{monthName(month)}</th>
                  <th>{monthName(other)}</th>
                  <th>相差</th>
                  <th>增減</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    [`用量（${unit}）`, 'amount', money],
                    [`${what}合計（元）`, 'total', money],
                    ['平均每度（元）', 'average', (v: number) => v.toFixed(2)],
                  ] as const
                ).map(([label, key, text]) => {
                  const cell = (cost: typeof current) =>
                    cost ? text(cost[key]) : '無資料';
                  const diff =
                    current && base ? costGap(current[key], base[key]) : 0;
                  return (
                    <tr key={key}>
                      <td>{label}</td>
                      <td>
                        <strong>{cell(current)}</strong>
                      </td>
                      <td>{cell(base)}</td>
                      <td>
                        {current && base
                          ? `${diff > 0 ? '+' : ''}${text(diff)}`
                          : '—'}
                      </td>
                      <td>
                        <ChangeText
                          value={
                            current && base
                              ? change(current[key], base[key])
                              : undefined
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="hint">
              {meterId
                ? `「${first!.data?.name}」不是計費表，金額是假設單獨計費的試算，基本費仍以整份契約計`
                : `依計費表「${first!.data?.name ?? '未設定'}」計算`}
              ；費率用當月的版本
              {kind === 'electric' && '，契約容量用目前的設定'}。
            </p>
            {days !== undefined && (
              <p className="analysis__warn">
                本月還沒過完，兩個月的用量都只算 1 日到 {days}{' '}
                日；基本費以整月計。
              </p>
            )}
          </KeepContent>
        )}
      </section>
    </AnalysisSplit>
  );
}
