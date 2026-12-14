import { useMemo, useState } from 'react';
import { CompareBars } from '../../shared/charts/CompareBars';
import { useLiveNow } from '../../shared/charts/use-live-now';
import type { Subject } from './energy-analysis';
import { loadLoadShedding } from './load-shedding';
import {
  bandNames,
  billOf,
  isSummer,
  loadTariffSettings,
  monthToDate,
  plans,
  saveTariffSettings,
  type TariffSettings,
} from './tariffs';
import { isVirtualId } from './virtual-meter';

const money = (value: number) => Math.round(value).toLocaleString('en-US');

/**
 * 電價分析：只用計費電表（代表台電帳單那一顆）的本月用電，依台電各方案試算。
 * 工程區列出全部方案並勾選要在能源管理顯示的；能源管理只顯示勾選的方案。
 */
export function TariffView({
  subjects,
  engineering,
}: {
  subjects: readonly Subject[];
  engineering: boolean;
}) {
  const [saved, setSaved] = useState(loadTariffSettings);
  const [draft, setDraft] = useState<TariffSettings>(saved);
  const [notice, setNotice] = useState('');
  // 電費以小時為單位計算，每分鐘更新即可
  const { now } = useLiveNow(60_000);
  const settings = engineering ? draft : saved;
  const [contractKw] = useState(() => loadLoadShedding().contractKw);

  const billing =
    subjects.find(({ id }) => id === settings.billingId) ??
    subjects.find(({ name }) => name === '全部') ??
    subjects[0];

  const uses = useMemo(
    () => (billing ? monthToDate(billing, now) : []),
    [billing, now],
  );
  const bills = plans
    .filter(({ id }) => engineering || settings.shownPlanIds.includes(id))
    .map((plan) => billOf(plan, uses, contractKw, now));
  const cheapest = Math.min(...bills.map(({ total }) => total));
  const kwh = uses.reduce((sum, { kwh: value }) => sum + value, 0);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  if (!billing) return <p className="panel">尚未建立電表。</p>;

  return (
    <div className="analysis">
      <section className="panel analysis__pick" aria-label="計費設定">
        <div className="analysis__row">
          計費電表
          {engineering ? (
            <select
              value={billing.id}
              onChange={(event) => {
                setDraft({ ...draft, billingId: event.target.value });
                setNotice('');
              }}
            >
              {subjects.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                  {isVirtualId(id) ? '（虛擬）' : ''}
                </option>
              ))}
            </select>
          ) : (
            <strong>{billing.name}</strong>
          )}
          <span>
            本月至今 <strong>{money(kwh)}</strong> 度 · 契約容量{' '}
            {money(contractKw)} kW（取自需量卸載）·{' '}
            {isSummer(new Date(now)) ? '夏月' : '非夏月'}
          </span>
        </div>
        <p className="analysis__warn">
          示範費率：單價與時段參考第三方整理的台電電價表，尚未核對台電公告。基本電費以整月計。
        </p>
      </section>
      {bills.length === 0 ? (
        <p className="panel">
          尚未選擇要顯示的計價方式，請由工程人員在工程區的電價分析勾選。
        </p>
      ) : (
        <>
          <section className="panel" aria-label="各方案電費">
            <h3>本月至今電費試算</h3>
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
                  const shown = draft.shownPlanIds.includes(plan.id);
                  return (
                    <tr key={plan.id}>
                      {engineering && (
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`${plan.group}${plan.name}在能源管理顯示`}
                            checked={shown}
                            onChange={() => {
                              setDraft({
                                ...draft,
                                shownPlanIds: shown
                                  ? draft.shownPlanIds.filter(
                                      (id) => id !== plan.id,
                                    )
                                  : [...draft.shownPlanIds, plan.id],
                              });
                              setNotice('');
                            }}
                          />
                        </td>
                      )}
                      <td>
                        <small>{plan.group}</small>
                        <br />
                        {plan.name}
                        {bill.total === cheapest && (
                          <span className="analysis__best">最省</span>
                        )}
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
            {engineering && (
              <div className="energy__toolbar">
                <button
                  type="button"
                  className="primary"
                  disabled={!dirty}
                  onClick={() => {
                    saveTariffSettings(draft);
                    setSaved(draft);
                    setNotice('已儲存。');
                  }}
                >
                  儲存電價設定
                </button>
                <output aria-live="polite">
                  {dirty ? '有未儲存的變更。' : notice}
                </output>
              </div>
            )}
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
