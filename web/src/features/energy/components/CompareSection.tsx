import { CompareBars, chartTheme } from '@/shared/charts';
import {
  baselineNames,
  compareRow,
  type Baseline,
  type Subject,
} from '../model/energy-analysis';
import { historyRanges, type HistoryRange } from '../model/meter-history';
import { format } from './format-amount';
import './energy-analysis.css';

export function CompareView({
  selected,
  range,
  baseline,
  unit,
}: {
  selected: readonly Subject[];
  range: HistoryRange;
  baseline: Baseline;
  unit: string;
}) {
  const rows = selected.map((item) => compareRow(item, baseline));
  const fallback = rows.filter(({ used }) => used !== baseline);
  const label = historyRanges.find(({ key: value }) => value === range)!.label;
  return (
    <section className="panel" aria-label="同期比較">
      <h3>
        本期與{baselineNames[baseline]}（{label}）
      </h3>
      {fallback.length > 0 && (
        <p className="analysis__warn">
          {fallback.map(({ item }) => item.name).join('、')}
          沒有去年資料，改與上一期比較。
        </p>
      )}
      <CompareBars
        label="同期比較"
        categories={rows.map(({ item }) => item.name)}
        unit={unit}
        series={[
          {
            name: baselineNames[baseline],
            values: rows.map(({ base }) => base ?? undefined),
            color: chartTheme.neutral,
          },
          {
            name: '本期',
            values: rows.map(({ item }) => item.usage ?? undefined),
          },
        ]}
      />
      <table className="analysis__table">
        <thead>
          <tr>
            <th>對象</th>
            <th>本期</th>
            <th>基準</th>
            <th>基準期</th>
            <th>增減</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ item, base, used, diff }) => {
            const amount = (value: number | null) =>
              value === null ? '無資料' : `${format(value)} ${unit}`;
            return (
              <tr key={item.id}>
                <td>{item.name}</td>
                <td>{amount(item.usage)}</td>
                <td>{baselineNames[used]}</td>
                <td>{amount(base)}</td>
                <td
                  className={
                    diff === undefined ? '' : diff > 0 ? 'is-up' : 'is-down'
                  }
                >
                  {diff === undefined
                    ? '—'
                    : `${diff > 0 ? '▲' : '▼'} ${Math.abs(diff).toFixed(1)}%`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
