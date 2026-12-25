import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import {
  CompareBars,
  SharePie,
  seriesColor,
  chartTheme,
} from '@/shared/charts';
import type { MeterKind } from '@/features/equipment';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { liveRefreshSec, meterUsagesQuery } from '../api/analysis';
import type { EnergySettings } from '../api/energy-store';
import { useComparison } from '../hooks/use-comparison';
import {
  baselineNames,
  compareRow,
  shareOf,
  units,
  withMembers,
  type AnalysisView,
  type Baseline,
  type Subject,
} from '../model/energy-analysis';
import { historyRanges, type HistoryRange } from '../model/meter-history';
import { TariffSection } from './TariffSection';
import { WaterTariffSection } from './WaterTariffSection';
import './energy-analysis.css';

const format = (value: number) =>
  value.toLocaleString('en-US', { maximumFractionDigits: 1 });

type Props = {
  kind: MeterKind;
  settings: EnergySettings;
  view: Exclude<AnalysisView, 'cards'>;
  engineering?: boolean;
};

/** 電表、水表分頁底下的分析內容（卡片以外的四種）。 */
export function EnergyAnalysis({
  kind,
  view,
  settings,
  engineering = false,
}: Props) {
  const [range, setRange] = useState<HistoryRange>('month');
  const live = view === 'live';
  // 期間只影響用量與同期比較
  const usages = useQuery(
    meterUsagesQuery(kind, live || view === 'cost' ? 'day' : range, live),
  );
  if (!usages.data)
    return usages.isError ? (
      <LoadError
        what="用量"
        error={usages.error}
        onRetry={() => void usages.refetch()}
      />
    ) : (
      <LoadingBlock what="用量" minHeight={200} />
    );
  const subjects = withMembers(usages.data, settings.virtualMeters);
  if (view === 'cost')
    return kind === 'electric' ? (
      <TariffSection subjects={subjects} engineering={engineering} />
    ) : (
      <WaterTariffSection subjects={subjects} engineering={engineering} />
    );
  if (!subjects.length) return <p className="panel">尚未建立可分析的表。</p>;
  return (
    <Comparison
      kind={kind}
      view={view}
      subjects={subjects}
      range={range}
      onRange={setRange}
      updating={usages.isPlaceholderData}
    />
  );
}

function Comparison({
  kind,
  view,
  subjects,
  range,
  onRange,
  updating,
}: {
  kind: MeterKind;
  view: 'usage' | 'live' | 'compare';
  subjects: readonly Subject[];
  range: HistoryRange;
  onRange: (range: HistoryRange) => void;
  /** 換了期間，新資料還沒讀到 */
  updating: boolean;
}) {
  const { loading, selection, problem, change } = useComparison(kind, subjects);
  const [baseline, setBaseline] = useState<Baseline>('lastYear');
  const unit = units[kind];

  const colorOf = useMemo(() => {
    const colors = new Map(
      subjects.map(({ name }, index) => [name, seriesColor(index)]),
    );
    return (name: string) => colors.get(name) ?? chartTheme.neutral;
  }, [subjects]);

  if (loading) return <LoadingBlock what="比較對象" minHeight={200} />;

  const selected = subjects.filter(({ id }) =>
    selection.subjectIds.includes(id),
  );
  const total = subjects.find(({ id }) => id === selection.totalId);

  return (
    <div className="analysis">
      <section className="panel analysis__pick" aria-label="比較對象">
        <div className="analysis__row">
          <strong>比較對象</strong>
          <button
            type="button"
            onClick={() => change({ subjectIds: subjects.map(({ id }) => id) })}
          >
            全選
          </button>
          <button type="button" onClick={() => change({ subjectIds: [] })}>
            全不選
          </button>
        </div>
        <div className="analysis__subjects">
          {subjects.map(({ id, name, virtual }) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={selection.subjectIds.includes(id)}
                onChange={(event) =>
                  change({
                    subjectIds: event.target.checked
                      ? [...selection.subjectIds, id]
                      : selection.subjectIds.filter((item) => item !== id),
                  })
                }
              />
              <span
                className="analysis__swatch"
                style={{ background: colorOf(name) }}
              />
              {name}
              {virtual && <small>虛擬</small>}
            </label>
          ))}
        </div>
        {view !== 'compare' && (
          <label className="analysis__row">
            圓餅總表（100%）
            <select
              value={selection.totalId ?? ''}
              onChange={(event) =>
                change({ totalId: event.target.value || null })
              }
            >
              <option value="">未指定（以勾選加總為 100%）</option>
              {subjects.map(({ id, name, virtual }) => (
                <option key={id} value={id}>
                  {name}
                  {virtual ? '（虛擬）' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        {view !== 'live' && (
          <div className="analysis__row">
            期間
            <select
              value={range}
              onChange={(event) => onRange(event.target.value as HistoryRange)}
            >
              {historyRanges.map(({ key: value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {view === 'compare' && (
              <>
                比較基準
                {(['lastYear', 'previous'] as const).map((value) => (
                  <label key={value}>
                    <input
                      type="radio"
                      name="baseline"
                      checked={baseline === value}
                      onChange={() => setBaseline(value)}
                    />
                    {baselineNames[value]}
                  </label>
                ))}
              </>
            )}
          </div>
        )}
        {problem && <p role="alert">選擇沒有存到帳號：{problem}</p>}
      </section>
      {updating ? (
        <LoadingBlock what="用量" minHeight={200} />
      ) : !selected.length ? (
        <p className="panel">請勾選至少一個比較對象。</p>
      ) : view === 'compare' ? (
        <CompareView
          selected={selected}
          range={range}
          baseline={baseline}
          unit={unit.amount}
        />
      ) : (
        <ShareView
          selected={selected}
          total={total}
          valueOf={(item) => (view === 'usage' ? item.usage : item.live)}
          title={
            view === 'usage'
              ? `${unit.amountName}（${historyRanges.find(({ key: value }) => value === range)!.label}）`
              : `目前${unit.rateName}（每 ${liveRefreshSec} 秒更新）`
          }
          unit={view === 'usage' ? unit.amount : unit.rate}
          colorOf={colorOf}
        />
      )}
    </div>
  );
}

function ShareView({
  selected,
  total,
  valueOf,
  title,
  unit,
  colorOf,
}: {
  selected: readonly Subject[];
  total: Subject | undefined;
  valueOf: (subject: Subject) => number | null;
  title: string;
  unit: string;
  colorOf: (name: string) => string;
}) {
  const share = shareOf(selected, total, valueOf);
  const bars =
    total && !selected.includes(total) ? [total, ...selected] : selected;
  return (
    <div className="analysis__charts">
      <section className="panel" aria-label={title}>
        <h3>{title}</h3>
        <CompareBars
          label={title}
          categories={bars.map(({ name }) => name)}
          unit={unit}
          series={[
            {
              name: title,
              values: bars.map((item) => valueOf(item) ?? undefined),
              colors: bars.map(({ name }) => colorOf(name)),
            },
          ]}
        />
      </section>
      <section className="panel" aria-label="佔比">
        <h3>
          佔比 · {total ? `${total.name} = 100%` : '勾選加總 = 100%'}
          {share.total !== undefined && (
            <small>
              {format(share.total)} {unit}
            </small>
          )}
        </h3>
        {share.slices.length > 0 ? (
          <SharePie
            label="佔比"
            unit={unit}
            slices={share.slices}
            colorOf={colorOf}
          />
        ) : (
          <p className="analysis__warn">
            {share.total === undefined
              ? '總表沒有資料，無法計算佔比。'
              : '勾選的表都沒有資料，無法計算佔比。'}
          </p>
        )}
        {share.missing.length > 0 && share.slices.length > 0 && (
          <p className="analysis__warn">
            沒有資料、未列入佔比：
            {share.missing.map(({ name }) => name).join('、')}
          </p>
        )}
        {share.overlap && (
          <p className="analysis__warn">
            勾選的表彼此重疊，加總超過總表，比例僅供參考。
          </p>
        )}
        {share.outside.length > 0 && (
          <p className="energy__hint">
            不在總表內、只列在長條圖：
            {share.outside.map(({ name }) => name).join('、')}
          </p>
        )}
        {!total && (
          <p className="energy__hint">未指定總表，看不出未勾選部分的用量。</p>
        )}
      </section>
    </div>
  );
}

function CompareView({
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
