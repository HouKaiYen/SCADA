import { useMemo, useState } from 'react';
import { CompareBars } from '../../shared/charts/CompareBars';
import { useLiveNow } from '../../shared/charts/use-live-now';
import type { Subject } from './energy-analysis';
import { monthToDate } from './tariffs';
import {
  calibers,
  loadWaterTariffSettings,
  saveWaterTariffSettings,
  waterBillOf,
  waterPlans,
  type WaterTariffSettings,
} from './water-tariffs';

const money = (value: number) => Math.round(value).toLocaleString('en-US');

/**
 * 水費分析：只用計費水表（代表自來水帳單那一顆）的本月用水，依各自來水事業的水價試算。
 * 工程區列出全部方案並勾選要在能源管理顯示的；能源管理只顯示勾選的方案。
 */
export function WaterTariffView({
  subjects,
  engineering,
}: {
  subjects: readonly Subject[];
  engineering: boolean;
}) {
  const [saved, setSaved] = useState(loadWaterTariffSettings);
  const [draft, setDraft] = useState<WaterTariffSettings>(saved);
  const [notice, setNotice] = useState('');
  const { now } = useLiveNow(60_000);
  const settings = engineering ? draft : saved;

  const billing =
    subjects.find(({ id }) => id === settings.billingId) ?? subjects[0];
  const uses = useMemo(
    () => (billing ? monthToDate(billing, now) : []),
    [billing, now],
  );
  const bills = waterPlans
    .filter(({ id }) => engineering || settings.shownPlanIds.includes(id))
    .map((plan) => waterBillOf(plan, uses, settings.caliber));
  const cheapest = Math.min(...bills.map(({ total }) => total));
  const m3 = uses.reduce((sum, { kwh }) => sum + kwh, 0);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  function change(next: WaterTariffSettings) {
    setDraft(next);
    setNotice('');
  }

  if (!billing) return <p className="panel">尚未建立水表。</p>;

  return (
    <div className="analysis">
      <section className="panel analysis__pick" aria-label="計費設定">
        <div className="analysis__row">
          計費水表
          {engineering ? (
            <select
              value={billing.id}
              onChange={(event) =>
                change({ ...draft, billingId: event.target.value })
              }
            >
              {subjects.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          ) : (
            <strong>{billing.name}</strong>
          )}
          水表口徑
          {engineering ? (
            <select
              value={settings.caliber}
              onChange={(event) =>
                change({ ...draft, caliber: Number(event.target.value) })
              }
            >
              {calibers.map((value) => (
                <option key={value} value={value}>
                  {value} mm
                </option>
              ))}
            </select>
          ) : (
            <strong>{settings.caliber} mm</strong>
          )}
          <span>
            本月至今 <strong>{money(m3)}</strong> 度（m³）
          </span>
        </div>
        <p className="analysis__warn">
          示範費率：單價、基本費與代徵費用參考網路整理，尚未核對自來水事業公告。基本費以整月計。
        </p>
      </section>
      {bills.length === 0 ? (
        <p className="panel">
          尚未選擇要顯示的計價方式，請由工程人員在工程區的水費分析勾選。
        </p>
      ) : (
        <>
          <section className="panel" aria-label="各方案水費">
            <h3>本月至今水費試算</h3>
            <table className="analysis__table">
              <thead>
                <tr>
                  {engineering && <th>在能源管理顯示</th>}
                  <th>計價方式</th>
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
                  const shown = draft.shownPlanIds.includes(plan.id);
                  return (
                    <tr key={plan.id}>
                      {engineering && (
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`${plan.group}${plan.name}在能源管理顯示`}
                            checked={shown}
                            onChange={() =>
                              change({
                                ...draft,
                                shownPlanIds: shown
                                  ? draft.shownPlanIds.filter(
                                      (id) => id !== plan.id,
                                    )
                                  : [...draft.shownPlanIds, plan.id],
                              })
                            }
                          />
                        </td>
                      )}
                      <td>
                        <small>{plan.group}</small>
                        <br />
                        {plan.name}
                        {bills.length > 1 && bill.total === cheapest && (
                          <span className="analysis__best">最省</span>
                        )}
                      </td>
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
                      <td>
                        <strong>{money(bill.total)}</strong>
                      </td>
                      <td>{m3 ? (bill.total / m3).toFixed(2) : '—'}</td>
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
                    saveWaterTariffSettings(draft);
                    setSaved(draft);
                    setNotice('已儲存。');
                  }}
                >
                  儲存水費設定
                </button>
                <output aria-live="polite">
                  {dirty ? '有未儲存的變更。' : notice}
                </output>
              </div>
            )}
          </section>
          {bills.length > 1 && (
            <section className="panel" aria-label="合計比較">
              <h3>合計比較（元）</h3>
              <CompareBars
                label="各方案水費合計"
                unit="元"
                categories={bills.map(
                  ({ plan }) => `${plan.group} ${plan.name}`,
                )}
                series={[
                  { name: '合計', values: bills.map(({ total }) => total) },
                ]}
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}
