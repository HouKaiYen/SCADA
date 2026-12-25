import { useQuery } from '@tanstack/react-query';
import { sessionQuery } from '@/features/auth';
import { CompareBars } from '@/shared/charts';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { demandSettingsQuery } from '../api/demand-shedding';
import { useTariff } from '../hooks/use-tariff';
import type { Subject } from '../model/energy-analysis';
import { bandNames, billOf, isSummer, plans } from '../model/tariffs';
import {
  BillingMeter,
  money,
  RateNote,
  SaveTariff,
  ShownCheckbox,
  SplitRule,
  UsageNotes,
} from './TariffParts';

const demandTime = (at: string) =>
  new Date(at).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

/**
 * 電價分析：只用計費電表（代表台電帳單那一顆）的本月用電，依台電各方案試算。
 * 工程區列出全部方案並勾選要在能源管理顯示的；能源管理只顯示勾選的方案。
 */
export function TariffSection({
  subjects,
  engineering,
}: {
  subjects: readonly Subject[];
  engineering: boolean;
}) {
  const tariff = useTariff('electric');
  // 需量卸載的設定不開放給不登入的訪客
  const { data: session } = useQuery(sessionQuery);
  const demand = useQuery({ ...demandSettingsQuery, enabled: !!session });
  if (!tariff.ready)
    return tariff.error ? (
      <LoadError what="電價分析" error={tariff.error} onRetry={tariff.retry} />
    ) : (
      <LoadingBlock what="電價分析" minHeight={200} />
    );
  if (!tariff.billing.billingId) return <p className="panel">尚未建立電表。</p>;

  const { settings, uses, now } = tariff;
  const contractKw = demand.data?.contractKw ?? undefined;
  const { maxDemand } = tariff.billing;
  const bills = plans
    .filter(({ id }) => engineering || settings.shownPlanIds.includes(id))
    .map((plan) =>
      billOf(
        plan,
        tariff.versionsOf(plan.id),
        uses,
        contractKw,
        now,
        maxDemand?.kw,
      ),
    );
  // 少了契約容量時各方案不能互相比較
  const cheapest =
    contractKw === undefined
      ? undefined
      : Math.min(...bills.map(({ total }) => total));
  const kwh = uses.reduce((sum, { kwh: value }) => sum + value, 0);

  return (
    <div className="analysis">
      <section className="panel analysis__pick" aria-label="計費設定">
        <div className="analysis__row">
          <BillingMeter
            label="計費電表"
            tariff={tariff}
            subjects={subjects}
            engineering={engineering}
          />
          <span>
            本月至今 <strong>{money(kwh)}</strong> 度 · 契約容量{' '}
            {contractKw === undefined
              ? '未設定'
              : `${money(contractKw)} kW（取自需量卸載）`}{' '}
            · 最高需量{' '}
            {maxDemand
              ? `${money(maxDemand.kw)} kW（${demandTime(maxDemand.at)}）`
              : '沒有功率資料，以每小時平均估算'}{' '}
            · {isSummer(new Date(now)) ? '夏月' : '非夏月'}
          </span>
        </div>
        <p className="analysis__warn">
          示範費率：單價與時段參考第三方整理的台電電價表，尚未核對台電公告。基本電費以整月計。
        </p>
        {contractKw === undefined && (
          <p className="analysis__warn">
            沒有契約容量，依容量計收的基本電費與超約附加未計入，無法比較哪個方案最省。
          </p>
        )}
        <UsageNotes tariff={tariff} />
      </section>
      {bills.length === 0 ? (
        <p className="panel">
          尚未選擇要顯示的計價方式，請由工程人員在工程區的電價分析勾選。
        </p>
      ) : (
        <>
          <section className="panel" aria-label="各方案電費">
            <h3>本月至今電費試算</h3>
            <SplitRule bills={bills} />
            <table className="analysis__table">
              <thead>
                <tr>
                  {engineering && <th>在能源管理顯示</th>}
                  <th>計價方式</th>
                  <th>流動電費</th>
                  <th>時段用電</th>
                  <th>基本電費</th>
                  <th>超約附加</th>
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
                      <td>
                        <small>{plan.group}</small>
                        <br />
                        {plan.name}
                        {bill.total === cheapest && (
                          <span className="analysis__best">最省</span>
                        )}
                        <RateNote periods={bill.periods} now={now} />
                      </td>
                      <td>{money(bill.energyCharge)}</td>
                      <td className="analysis__bands">
                        {bill.bands.length
                          ? bill.bands.map(({ band, kwh: value }) => (
                              <span key={band}>
                                {bandNames[band]} {money(value)} 度
                              </span>
                            ))
                          : '不分時段'}
                      </td>
                      <td>{money(bill.basicCharge)}</td>
                      <td>{bill.overage ? money(bill.overage) : '—'}</td>
                      <td>
                        <strong>{money(bill.total)}</strong>
                      </td>
                      <td>{kwh ? (bill.total / kwh).toFixed(2) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {engineering && <SaveTariff label="儲存電價設定" tariff={tariff} />}
          </section>
          <section className="panel" aria-label="合計比較">
            <h3>合計比較（元）</h3>
            <CompareBars
              label="各方案電費合計"
              unit="元"
              categories={bills.map(({ plan }) => `${plan.group} ${plan.name}`)}
              series={[
                { name: '合計', values: bills.map(({ total }) => total) },
              ]}
            />
          </section>
        </>
      )}
    </div>
  );
}
