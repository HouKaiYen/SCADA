import { useQuery } from '@tanstack/react-query';
import { chartTheme, seriesColor, MiniPie } from '@/shared/charts';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { loadEquipmentData, siteInfo } from '@/features/equipment';
import {
  bindingErrors,
  formatHours,
  formatPercent,
  reliabilityPercent,
  signalOptions,
  timeShares,
  type ReliabilityBindings,
} from '../model/reliability';
import type { ReliabilityResult } from '../api/reliability-source';
import { bindingsQuery, resultsQuery } from '../api/reliability-queries';
import './reliability.css';

/** 圓餅的顏色：運轉為主色、過載為紅、離線為中性色；圖例與圓餅共用。 */
const shareColors = {
  run: seriesColor(0),
  overload: seriesColor(7),
  offline: chartTheme.neutral,
} as const;

/** 監控區：各設備的累計運轉、累計過載與可靠度，可靠度低的在前。 */
export function ReliabilityReport() {
  const bindings = useQuery(bindingsQuery);
  const results = useQuery(resultsQuery);
  const failed = [bindings, results].find((query) => query.isError);

  return (
    <section className="panel reliability">
      <h2>設備可靠度</h2>
      <p>可靠度＝累計運轉 ÷（累計運轉＋累計過載），離線時間不影響可靠度。</p>
      {bindings.data && results.data ? (
        <ReliabilityRows bindings={bindings.data} results={results.data} />
      ) : failed ? (
        <LoadError
          what="可靠度資料"
          error={failed.error}
          onRetry={() => {
            void bindings.refetch();
            void results.refetch();
          }}
        />
      ) : (
        <LoadingBlock what="可靠度資料" minHeight={200} />
      )}
    </section>
  );
}

function ReliabilityRows({
  bindings,
  results,
}: {
  bindings: ReliabilityBindings;
  results: readonly ReliabilityResult[];
}) {
  const { equipment, points } = loadEquipmentData();
  const site = siteInfo();
  const selected = equipment.filter(({ id }) => bindings[id]);
  // 點位移除由伺服器標示，點位狀態改變由目前的點位定義判斷
  const ready = selected.filter(
    ({ id }) =>
      Object.keys(bindingErrors(bindings[id], signalOptions(id, points)))
        .length === 0,
  );
  const rows = ready
    .flatMap((item) => {
      const accumulated = results.find(
        ({ equipmentId }) => equipmentId === item.id,
      )?.accumulated;
      return accumulated
        ? [{ item, accumulated, percent: reliabilityPercent(accumulated) }]
        : [];
    })
    .sort((a, b) => a.percent - b.percent);
  const broken = selected.length - ready.length;

  return (
    <>
      {broken > 0 && (
        <p role="status">
          有 {broken} 台設備的點位已變更，需由工程人員重新選擇後才會顯示。
        </p>
      )}
      {selected.length === 0 ? (
        <p>尚未選擇要分析的設備，請由工程人員在圖控的「可靠度分析」設定。</p>
      ) : rows.length === 0 ? null : (
        <>
          <ul className="reliability__legend" aria-label="時間分布圖例">
            {timeShares({
              runMinutes: 0,
              overloadMinutes: 0,
              offlineMinutes: 0,
            }).map(({ key, label }) => (
              <li key={key}>
                <span
                  className="reliability__swatch"
                  style={{ background: shareColors[key] }}
                  aria-hidden="true"
                />
                {label}
              </li>
            ))}
          </ul>
          <div className="reliability__scroll">
            <table className="reliability__table reliability__table--report">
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
                  <th scope="col">時間分布</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ item, accumulated, percent }) => (
                  <tr key={item.id}>
                    <th scope="row">{item.name}</th>
                    <td data-label="位置">
                      {site.subsystemName(item.subsystemId)}／
                      {site.pageName(item.pageId)}
                    </td>
                    <td data-number data-label="累計運轉">
                      {formatHours(accumulated.runMinutes)}
                    </td>
                    <td data-number data-label="累計過載">
                      {formatHours(accumulated.overloadMinutes)}
                    </td>
                    <td data-number data-label="累計離線">
                      {formatHours(accumulated.offlineMinutes)}
                    </td>
                    <td data-number data-label="可靠度">
                      <strong>{formatPercent(percent)}</strong>
                      {accumulated.runMinutes + accumulated.overloadMinutes ===
                        0 && <small>尚無累計時間</small>}
                    </td>
                    <td className="reliability__pie">
                      {timeShares(accumulated).some(
                        ({ minutes }) => minutes > 0,
                      ) && (
                        <MiniPie
                          label={`${item.name} 時間分布`}
                          slices={timeShares(accumulated).map(
                            ({ key, label, minutes }) => ({
                              label,
                              value: minutes,
                              color: shareColors[key],
                            }),
                          )}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
