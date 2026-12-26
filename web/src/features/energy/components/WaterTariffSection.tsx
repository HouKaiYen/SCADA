import type { ReactNode } from 'react';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { useTariff } from '../hooks/use-tariff';
import type { Subject } from '../model/energy-analysis';
import { calibers, waterBillOf, waterPlans } from '../model/water-tariffs';
import { AnalysisSplit } from './AnalysisSplit';
import {
  BillingMeter,
  money,
  NoUsage,
  PlanCell,
  SaveTariff,
  ShownCheckbox,
  SplitRule,
  Tile,
  TotalCell,
  UsageNotes,
} from './TariffParts';

/**
 * 水費分析：只用計費水表（代表自來水帳單那一顆）當月的用水，依各自來水事業的水價試算。
 * 工程區列出全部方案並勾選要在能源管理顯示的；能源管理只顯示勾選的方案。
 */
export function WaterTariffSection({
  subjects,
  engineering,
  month,
  picker,
}: {
  subjects: readonly Subject[];
  engineering: boolean;
  /** 左側最上方的月份選擇 */
  picker: ReactNode;
  /** 未給為本月至今 */
  month?: string;
}) {
  const tariff = useTariff('water', month);
  if (!tariff.ready)
    return (
      <AnalysisSplit side={picker}>
        {tariff.error ? (
          <LoadError
            what="水費分析"
            error={tariff.error}
            onRetry={tariff.retry}
          />
        ) : (
          <LoadingBlock what="水費分析" minHeight={200} />
        )}
      </AnalysisSplit>
    );
  if (!tariff.billing.billingId) return <p className="panel">尚未建立水表。</p>;

  const { settings, uses, now, periodName } = tariff;
  const caliber = settings.caliber ?? 50;
  const bills = waterPlans
    .filter(({ id }) => engineering || settings.shownPlanIds.includes(id))
    .map((plan) =>
      waterBillOf(plan, tariff.versionsOf(plan.id), uses, caliber, now),
    );
  const cheapest = Math.min(...bills.map(({ total }) => total));
  const highest = Math.max(...bills.map(({ total }) => total));
  const m3 = uses.reduce((sum, { kwh }) => sum + kwh, 0);

  return (
    <AnalysisSplit
      busy={tariff.switching}
      side={
        <>
          {picker}
          <section aria-label="計費設定">
            <BillingMeter
              label="計費水表"
              tariff={tariff}
              subjects={subjects}
              engineering={engineering}
            />
            {engineering && (
              <>
                <label className="analysis__field">
                  水表口徑
                  <select
                    value={caliber}
                    onChange={(event) =>
                      tariff.change({ caliber: Number(event.target.value) })
                    }
                  >
                    {calibers.map((value) => (
                      <option key={value} value={value}>
                        {value} mm
                      </option>
                    ))}
                  </select>
                </label>
                <SaveTariff label="儲存水費設定" tariff={tariff} />
              </>
            )}
            <UsageNotes tariff={tariff} />
            <p className="analysis__source">
              內建費率取自台灣自來水公司 2026/03/04 與臺北自來水事業處
              2016/03/01
              起的公告；污水下水道使用費與水源保育費依所在地不同，請工程人員在能源管理的「費率」確認。基本費以整月計。
            </p>
          </section>
        </>
      }
    >
      <dl className="analysis__tiles">
        <Tile label={`${periodName}用水`}>
          {tariff.empty ? '沒有用量' : `${money(m3)} 度（m³）`}
        </Tile>
        <Tile label="口徑">{caliber} mm</Tile>
      </dl>
      {tariff.empty ? (
        <NoUsage tariff={tariff} />
      ) : bills.length === 0 ? (
        <p className="panel">
          尚未選擇要顯示的計價方式，請由工程人員在工程區的水費分析勾選。
        </p>
      ) : (
        <section className="panel" aria-label="各方案水費">
          <h3>
            {periodName}水費試算<small>單位：元</small>
          </h3>
          <SplitRule bills={bills} />
          <table className="analysis__table analysis__table--bills">
            <thead>
              <tr>
                {engineering && <th title="在能源管理顯示">顯示</th>}
                <th className="analysis__plan">計價方式</th>
                <th>用水費</th>
                <th>各段用水</th>
                <th>基本費</th>
                <th>代徵費用</th>
                <th>合計</th>
                <th>平均每度</th>
              </tr>
            </thead>
            <tbody>
              {bills.map((bill) => {
                const { plan } = bill;
                return (
                  <tr key={plan.id}>
                    {engineering && (
                      <td>
                        <ShownCheckbox tariff={tariff} plan={plan} />
                      </td>
                    )}
                    <PlanCell
                      plan={plan}
                      best={bills.length > 1 && bill.total === cheapest}
                      periods={bill.periods}
                      now={now}
                    />
                    <td>{money(bill.usageCharge)}</td>
                    <td className="analysis__bands">
                      {bill.tiers.map(({ upTo, m3: value }, index) => (
                        <span key={upTo}>
                          第 {index + 1} 段
                          {upTo === Infinity ? '' : `（≤${upTo}）`}{' '}
                          {money(value)} 度
                        </span>
                      ))}
                    </td>
                    <td>{money(bill.basicCharge)}</td>
                    <td>{money(bill.levyCharge)}</td>
                    <TotalCell total={bill.total} max={highest} />
                    <td>{m3 ? (bill.total / m3).toFixed(2) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </AnalysisSplit>
  );
}
