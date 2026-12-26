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
import {
  change,
  dayStart,
  dayText,
  fullDays,
  monthName,
  monthSegment,
  shiftMonth,
} from '../model/range-comparison';
import { billOf, plans, usesOf } from '../model/tariffs';
import { waterBillOf, waterPlans } from '../model/water-tariffs';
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

  const all: readonly { id: string; name: string; group?: string }[] =
    kind === 'electric' ? plans : waterPlans;
  const shown = all.filter(({ id }) =>
    tariff.settings.shownPlanIds.includes(id),
  );
  const options = shown.length ? shown : all;
  const planId = chosen ?? options[0]!.id;
  // 其中一個月還沒過完時，兩邊只算相同的天數
  const partial = month === thisMonth || other === thisMonth;
  const days = partial ? fullDays(today) : undefined;

  /** 沒有保存用量的月份無法計算。 */
  const costOf = (value: string, usage: BillingUsage) => {
    const end = dayStart(monthSegment(value, days).to).getTime() + 86_400_000;
    const hours = usage.hours.filter(({ at }) => Date.parse(at) < end);
    if (hours.every((hour) => hour.usage === null)) return undefined;
    const uses = usesOf(hours);
    const until = Math.min(end - 1000, now);
    const versions = tariff.versionsOf(planId);
    const total =
      kind === 'electric'
        ? billOf(
            plans.find(({ id }) => id === planId)!,
            versions,
            uses,
            demand.data?.contractKw ?? undefined,
            until,
          ).total
        : waterBillOf(
            waterPlans.find(({ id }) => id === planId)!,
            versions,
            uses,
            tariff.settings.caliber ?? 50,
            until,
          ).total;
    const amount = uses.reduce((sum, { kwh }) => sum + kwh, 0);
    return { amount, total, average: amount ? total / amount : 0 };
  };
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
                {options.map(({ id, name, group }) => (
                  <option key={id} value={id}>
                    {group ? `${group} ${name}` : name}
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
                  const raw = current && base ? current[key] - base[key] : 0;
                  // 不到最小顯示單位的差距視為 0，避免出現 -0.00
                  const diff = Math.abs(raw) < 0.005 ? 0 : raw;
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
            {partial && (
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
