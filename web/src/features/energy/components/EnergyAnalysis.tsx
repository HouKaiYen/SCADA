import { useMemo, useState } from 'react';
import {
  CompareBars,
  SharePie,
  seriesColor,
  chartTheme,
  useLiveNow,
} from '@/shared/charts';
import type { MeterKind } from '@/features/equipment';
import type { EnergySettings } from '../api/energy-store';
import {
  baselineNames,
  baselineUsage,
  liveOf,
  loadSubjects,
  shareOf,
  units,
  usageOf,
  type AnalysisView,
  type Baseline,
  type Subject,
} from '../model/energy-analysis';
import { historyRanges, type HistoryRange } from '../model/meter-history';
import { isVirtualId } from '../model/virtual-meter';
import { TariffSection } from './TariffSection';
import { WaterTariffSection } from './WaterTariffSection';
import './energy-analysis.css';

type Selection = { ids: readonly string[]; totalId?: string };

const key = 'scada-preview-energy-analysis';

function loadSelection(kind: MeterKind, subjects: readonly Subject[]) {
  try {
    const all = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<
      Record<MeterKind, Selection>
    >;
    if (all[kind]) return all[kind];
  } catch {
    // 讀不到就用預設
  }
  // 預設：全選，總表為第一個虛擬電表
  return {
    ids: subjects.map(({ id }) => id),
    totalId: subjects.find(({ id }) => isVirtualId(id))?.id,
  };
}

function saveSelection(kind: MeterKind, selection: Selection) {
  let all = {};
  try {
    all = JSON.parse(localStorage.getItem(key) ?? '{}') as object;
  } catch {
    // 覆寫損毀的資料
  }
  localStorage.setItem(key, JSON.stringify({ ...all, [kind]: selection }));
}

const format = (value: number) =>
  value.toLocaleString('en-US', { maximumFractionDigits: 1 });

/** 電表、水表分頁底下的分析內容（卡片以外的四種）。 */
export function EnergyAnalysis({
  kind,
  view,
  settings,
  engineering = false,
}: {
  kind: MeterKind;
  settings: EnergySettings;
  view: Exclude<AnalysisView, 'cards'>;
  engineering?: boolean;
}) {
  const [subjects] = useState(() =>
    loadSubjects(
      kind,
      settings.orders[kind].equipmentIds,
      settings.virtualMeters,
    ),
  );
  const [selection, setSelection] = useState(() =>
    loadSelection(kind, subjects),
  );
  const [range, setRange] = useState<HistoryRange>('month');
  const [baseline, setBaseline] = useState<Baseline>('lastYear');
  const { now } = useLiveNow();
  const unit = units[kind];

  function update(next: Selection) {
    setSelection(next);
    saveSelection(kind, next);
  }

  const colorOf = useMemo(() => {
    const colors = new Map(
      subjects.map(({ name }, index) => [name, seriesColor(index)]),
    );
    return (name: string) => colors.get(name) ?? chartTheme.neutral;
  }, [subjects]);

  if (view === 'cost')
    return kind === 'electric' ? (
      <TariffSection subjects={subjects} engineering={engineering} />
    ) : (
      <WaterTariffSection subjects={subjects} engineering={engineering} />
    );

  if (!subjects.length) return <p className="panel">尚未建立可分析的表。</p>;

  const selected = subjects.filter(({ id }) => selection.ids.includes(id));
  const total = subjects.find(({ id }) => id === selection.totalId);

  return (
    <div className="analysis">
      <section className="panel analysis__pick" aria-label="比較對象">
        <div className="analysis__row">
          <strong>比較對象</strong>
          <button
            type="button"
            onClick={() =>
              update({ ...selection, ids: subjects.map(({ id }) => id) })
            }
          >
            全選
          </button>
          <button
            type="button"
            onClick={() => update({ ...selection, ids: [] })}
          >
            全不選
          </button>
        </div>
        <div className="analysis__subjects">
          {subjects.map(({ id, name }) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={selection.ids.includes(id)}
                onChange={(event) =>
                  update({
                    ...selection,
                    ids: event.target.checked
                      ? [...selection.ids, id]
                      : selection.ids.filter((item) => item !== id),
                  })
                }
              />
              <span
                className="analysis__swatch"
                style={{ background: colorOf(name) }}
              />
              {name}
              {isVirtualId(id) && <small>虛擬</small>}
            </label>
          ))}
        </div>
        {view !== 'compare' && (
          <label className="analysis__row">
            圓餅總表（100%）
            <select
              value={selection.totalId ?? ''}
              onChange={(event) =>
                update({
                  ...selection,
                  totalId: event.target.value || undefined,
                })
              }
            >
              <option value="">未指定（以勾選加總為 100%）</option>
              {subjects.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                  {isVirtualId(id) ? '（虛擬）' : ''}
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
              onChange={(event) => setRange(event.target.value as HistoryRange)}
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
      </section>
      {!selected.length ? (
        <p className="panel">請勾選至少一個比較對象。</p>
      ) : view === 'compare' ? (
        <CompareView
          selected={selected}
          range={range}
          baseline={baseline}
          now={now}
          unit={unit.amount}
        />
      ) : (
        <ShareView
          selected={selected}
          total={total}
          valueOf={(item) =>
            view === 'usage' ? usageOf(item, range, now) : liveOf(item, now)
          }
          title={
            view === 'usage'
              ? `${unit.amountName}（${historyRanges.find(({ key: value }) => value === range)!.label}）`
              : `目前${unit.rateName}（每 5 秒更新）`
          }
          unit={view === 'usage' ? unit.amount : unit.rate}
          colorOf={colorOf}
        />
      )}
      <p className="energy__hint">目前為示範數據。</p>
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
  valueOf: (subject: Subject) => number;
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
              values: bars.map(valueOf),
              colors: bars.map(({ name }) => colorOf(name)),
            },
          ]}
        />
      </section>
      <section className="panel" aria-label="佔比">
        <h3>
          佔比 · {total ? `${total.name} = 100%` : '勾選加總 = 100%'}
          <small>
            {format(share.total)} {unit}
          </small>
        </h3>
        <SharePie
          label="佔比"
          unit={unit}
          slices={share.slices}
          colorOf={colorOf}
        />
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
  now,
  unit,
}: {
  selected: readonly Subject[];
  range: HistoryRange;
  baseline: Baseline;
  now: number;
  unit: string;
}) {
  const rows = selected.map((item) => {
    const current = usageOf(item, range, now);
    const lastYear = baselineUsage(item, range, now, 'lastYear');
    // 沒有去年資料時改與上一期比較
    const used: Baseline =
      baseline === 'lastYear' && lastYear === undefined ? 'previous' : baseline;
    const base =
      used === 'lastYear' ? lastYear : baselineUsage(item, range, now, used);
    return { item, current, base, used };
  });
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
            values: rows.map(({ base }) => base),
            color: chartTheme.neutral,
          },
          { name: '本期', values: rows.map(({ current }) => current) },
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
          {rows.map(({ item, current, base, used }) => {
            const diff = base ? ((current - base) / base) * 100 : undefined;
            return (
              <tr key={item.id}>
                <td>{item.name}</td>
                <td>
                  {format(current)} {unit}
                </td>
                <td>{baselineNames[used]}</td>
                <td>{base === undefined ? '—' : `${format(base)} ${unit}`}</td>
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
