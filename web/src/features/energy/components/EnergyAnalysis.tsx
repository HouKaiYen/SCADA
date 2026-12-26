import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { seriesColor, chartTheme } from '@/shared/charts';
import type { MeterKind } from '@/features/equipment';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { liveRefreshSec, meterUsagesQuery } from '../api/analysis';
import type { EnergySettings } from '../api/energy-store';
import { useComparison } from '../hooks/use-comparison';
import {
  baselineNames,
  units,
  withMembers,
  type AnalysisView,
  type Baseline,
  type Subject,
} from '../model/energy-analysis';
import { historyRanges, type HistoryRange } from '../model/meter-history';
import { CompareView } from './CompareSection';
import { RangeComparison } from './RangeComparison';
import { ShareView } from './ShareSection';
import { TariffSection } from './TariffSection';
import { WaterTariffSection } from './WaterTariffSection';
import './energy-analysis.css';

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
  if (view === 'ranges')
    return <RangeComparison key={kind} kind={kind} subjects={subjects} />;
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
