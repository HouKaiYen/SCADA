import { useQuery } from '@tanstack/react-query';
import { sessionQuery } from '@/features/auth';
import { CompareBars } from '@/shared/charts';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { demandSettingsQuery } from '../api/demand-shedding';
import { useTariff } from '../hooks/use-tariff';
import type { Subject } from '../model/energy-analysis';
import { bandNames, isSummer } from '../model/tariff-calendar';
import { billOf, plans } from '../model/tariffs';
import {
  BillingMeter,
  money,
  NoUsage,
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

/** 當月 1 日到 now 的季節；高壓以上與表燈、低壓的夏月起迄不同，不一致時分開列出。 */
function seasonText(now: number) {
  const last = new Date(now);
  const first = new Date(last.getFullYear(), last.getMonth(), 1);
  const name = (supply: 'low' | 'high') => {
    const [from, to] = [first, last].map((date) =>
      isSummer(date, supply) ? '夏月' : '非夏月',
    );
    return from === to ? to : `${from}轉${to}`;
  };
  return name('low') === name('high')
    ? name('low')
    : `表燈與低壓${name('low')}、高壓以上${name('high')}`;
}

/**
 * 電價分析：只用計費電表（代表台電帳單那一顆）當月的用電，依台電各方案試算。
 * 工程區列出全部方案並勾選要在能源管理顯示的；能源管理只顯示勾選的方案。
 */
export function TariffSection({
  subjects,
  engineering,
  month,
}: {
  subjects: readonly Subject[];
  engineering: boolean;
  /** 未給為本月至今 */
  month?: string;
}) {
  const tariff = useTariff('electric', month);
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

  const { settings, uses, now, past, periodName } = tariff;
  const contractKw = demand.data?.contractKw ?? undefined;
  const { maxDemand } = tariff.billing;
  const bills = plans
    .filter(({ id }) => engineering || settings.shownPlanIds.includes(id))
    .map((plan) =>
      billOf(plan, tariff.versionsOf(plan.id), uses, contractKw, now),
    );
  // 少了契約容量時各方案不能互相比較
  const cheapest =
    contractKw === undefined
      ? undefined
      : Math.min(...bills.map(({ total }) => total));
  const kwh = uses.reduce((sum, { kwh: value }) => sum + value, 0);

  return (
    <div className="analysis" aria-busy={tariff.switching}>
      <section className="panel analysis__pick" aria-label="計費設定">
        <div className="analysis__row">
          <BillingMeter
            label="計費電表"
            tariff={tariff}
            subjects={subjects}
            engineering={engineering}
          />
          <span className="analysis__summary">
            {periodName}{' '}
            <strong>{tariff.empty ? '沒有用量' : `${money(kwh)} 度`}</strong> ·
            契約容量{' '}
            {contractKw === undefined
              ? '未設定'
              : `${money(contractKw)} kW（${past ? '需量卸載目前的設定' : '取自需量卸載'}）`}{' '}
            {!tariff.empty &&
              `· 最高需量 ${
                maxDemand
                  ? `${money(maxDemand.kw)} kW（${demandTime(maxDemand.at)}）`
                  : '沒有功率資料，以每小時平均估算'
              } `}
            · {seasonText(now)}
          </span>
        </div>
        <p className="analysis__warn">
          內建費率與計算方式取自台電 2025/10/01
          起實施的電價表。基本電費以整月計，標準型時間電價以三相用戶計；未計功率因數調整。
        </p>
        {contractKw === undefined && (
          <p className="analysis__warn">
            沒有契約容量，依容量計收的基本電費與超約附加未計入，無法比較哪個方案最省。
            {engineering &&
              '請到上方「卡片」，在下面的「需量卸載」填寫契約容量並儲存，不必啟用卸載。'}
          </p>
        )}
        <UsageNotes tariff={tariff} />
      </section>
      {tariff.empty ? (
        <NoUsage tariff={tariff} />
      ) : bills.length === 0 ? (
        <p className="panel">
          尚未選擇要顯示的計價方式，請由工程人員在工程區的電價分析勾選。
        </p>
      ) : (
        <>
          <section className="panel" aria-label="各方案電費">
            <h3>{periodName}電費試算</h3>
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
                        {bill.extraCharge > 0 && (
                          <span>超過度數加計 {money(bill.extraCharge)} 元</span>
                        )}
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
