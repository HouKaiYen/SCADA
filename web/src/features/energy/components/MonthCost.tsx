import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { sessionQuery } from '@/features/auth';
import type { MeterKind } from '@/features/equipment';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { demandSettingsQuery } from '../api/demand-shedding';
import { useTariff } from '../hooks/use-tariff';
import { units } from '../model/energy-analysis';
import {
  change,
  dayStart,
  dayText,
  fullDays,
  monthSegment,
  shiftMonth,
} from '../model/range-comparison';
import { sampleUses } from '../model/range-sample';
import { billOf, plans } from '../model/tariffs';
import { waterBillOf, waterPlans } from '../model/water-tariffs';
import { ChangeText } from './ChangeText';
import { money } from './TariffParts';

const monthName = (month: string) =>
  `${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月`;

/** 電費或水費：任選一個月，與上個月、去年同月或指定的月份比較。 */
export function MonthCost({ kind, now }: { kind: MeterKind; now: number }) {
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
  if (!tariff.ready)
    return tariff.error ? (
      <LoadError what={what} error={tariff.error} onRetry={tariff.retry} />
    ) : (
      <LoadingBlock what={what} minHeight={160} />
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

  const costOf = (value: string) => {
    const segment = monthSegment(value, days);
    const uses = sampleUses(
      kind,
      tariff.billing.name ?? '計費表',
      segment,
      now,
    );
    const end = Math.min(dayStart(segment.to).getTime() + 86_399_000, now);
    const versions = tariff.versionsOf(planId);
    const total =
      kind === 'electric'
        ? billOf(
            plans.find(({ id }) => id === planId)!,
            versions,
            uses,
            demand.data?.contractKw ?? undefined,
            end,
          ).total
        : waterBillOf(
            waterPlans.find(({ id }) => id === planId)!,
            versions,
            uses,
            tariff.settings.caliber ?? 50,
            end,
          ).total;
    const amount = uses.reduce((sum, { kwh }) => sum + kwh, 0);
    return { amount, total, average: amount ? total / amount : 0 };
  };
  const valid = month && other && month <= thisMonth && other <= thisMonth;
  const current = valid ? costOf(month) : undefined;
  const base = valid ? costOf(other) : undefined;
  const unit = units[kind].amount;

  return (
    <section className="panel ranges" aria-label={`${what}月份比較`}>
      <h3>{what}月份比較</h3>
      <div className="analysis__row">
        <label>
          月份
          <input
            type="month"
            value={month}
            max={thisMonth}
            onChange={(event) => setMonth(event.target.value)}
          />
        </label>
        <label>
          跟
          <input
            type="month"
            aria-label="對照月份"
            value={other}
            max={thisMonth}
            onChange={(event) => setOther(event.target.value)}
          />
          比
        </label>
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
        <label>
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
      </div>
      {!current || !base ? (
        <p className="field-error">請選擇兩個不晚於本月的月份。</p>
      ) : (
        <>
          <table className="analysis__table">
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
                const raw = current[key] - base[key];
                // 不到最小顯示單位的差距視為 0，避免出現 -0.00
                const diff = Math.abs(raw) < 0.005 ? 0 : raw;
                return (
                  <tr key={key}>
                    <td>{label}</td>
                    <td>
                      <strong>{text(current[key])}</strong>
                    </td>
                    <td>{text(base[key])}</td>
                    <td>
                      {diff > 0 ? '+' : ''}
                      {text(diff)}
                    </td>
                    <td>
                      <ChangeText value={change(current[key], base[key])} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {partial && (
            <p className="analysis__warn">
              本月還沒過完，兩個月的用量都只算 1 日到 {days}{' '}
              日；基本費以整月計。
            </p>
          )}
        </>
      )}
    </section>
  );
}
