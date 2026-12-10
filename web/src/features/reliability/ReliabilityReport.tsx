import { loadIo } from '../io/io-store';
import { siteInfo } from '../io/point-shared';
import {
  bindingErrors,
  formatHours,
  formatPercent,
  reliabilityPercent,
  signalOptions,
} from './reliability';
import { demoAccumulated, loadBindings } from './reliability-store';
import './reliability.css';

/** 監控區：各設備的累計運轉、累計過載與可靠度，可靠度低的在前。 */
export function ReliabilityReport() {
  const { equipment, points } = loadIo();
  const bindings = loadBindings();
  const site = siteInfo();
  const selected = equipment.filter(({ id }) => bindings[id]);
  const ready = selected.filter(
    ({ id }) =>
      Object.keys(bindingErrors(bindings[id], signalOptions(id, points)))
        .length === 0,
  );
  const rows = ready
    .map((item) => {
      const accumulated = demoAccumulated(item.id);
      return { item, accumulated, percent: reliabilityPercent(accumulated) };
    })
    .sort((a, b) => a.percent - b.percent);
  const broken = selected.length - ready.length;

  return (
    <section className="panel reliability">
      <h2>設備可靠度</h2>
      <p>
        可靠度＝累計運轉
        ÷（累計運轉＋累計過載），離線時間不影響可靠度。目前為示範數據。
      </p>
      {broken > 0 && (
        <p role="status">
          有 {broken} 台設備的點位已變更，需由工程人員重新選擇後才會顯示。
        </p>
      )}
      {rows.length === 0 ? (
        <p>尚未選擇要分析的設備，請由工程人員在圖控的「可靠度分析」設定。</p>
      ) : (
        <div className="reliability__scroll">
          <table className="reliability__table">
            <thead>
              <tr>
                <th scope="col">設備</th>
                <th scope="col">子系統／頁面</th>
                <th scope="col" data-number>
                  累計運轉時間
                </th>
                <th scope="col" data-number>
                  累計過載時間
                </th>
                <th scope="col" data-number>
                  累計離線時間
                </th>
                <th scope="col" data-number>
                  可靠度
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ item, accumulated, percent }) => (
                <tr key={item.id}>
                  <th scope="row">{item.name}</th>
                  <td>
                    {site.subsystemName(item.subsystemId)}／
                    {site.floorName(item.floorId)}
                  </td>
                  <td data-number>{formatHours(accumulated.runMinutes)}</td>
                  <td data-number>
                    {formatHours(accumulated.overloadMinutes)}
                  </td>
                  <td data-number>{formatHours(accumulated.offlineMinutes)}</td>
                  <td data-number>
                    <strong>{formatPercent(percent)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
