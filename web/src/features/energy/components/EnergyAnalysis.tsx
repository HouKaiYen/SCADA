import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { seriesColor, chartTheme } from '@/shared/charts';
import type { MeterKind } from '@/features/equipment';
import {
  KeepContent,
  LoadError,
  LoadingBlock,
  SegmentedTabs,
} from '@/shared/ui';
import { liveRefreshSec, meterUsagesQuery } from '../api/analysis';
import type { EnergySettings } from '../api/energy-store';
import { useComparison } from '../hooks/use-comparison';
import {
  units,
  withMembers,
  type AnalysisView,
  type Subject,
} from '../model/energy-analysis';
import { historyRanges, type HistoryRange } from '../model/meter-history';
import { AnalysisSplit } from './AnalysisSplit';
import { MonthCost } from './MonthCost';
import { MonthPicker } from './MonthPicker';
import { ShareView } from './ShareSection';
import { SubjectPicker } from './SubjectPicker';
import { TariffSection } from './TariffSection';
import { noSubject, UsageComparison } from './UsageComparison';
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
  const [month, setMonth] = useState<string>();
  const live = view === 'live';
  // 期間只影響用量分析
  const usages = useQuery(
    meterUsagesQuery(kind, view === 'usage' ? range : 'day', live),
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
  if (view === 'cost') {
    const Section = kind === 'electric' ? TariffSection : WaterTariffSection;
    return (
      <Section
        subjects={subjects}
        engineering={engineering}
        month={month}
        picker={<MonthPicker month={month} onChange={setMonth} />}
      />
    );
  }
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
  const [compared, setCompared] = useState<'usage' | 'cost'>('usage');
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

  const targets = (
    <SubjectPicker
      subjects={subjects}
      chosenIds={selection.subjectIds}
      colorOf={view === 'compare' ? undefined : colorOf}
      onChange={(subjectIds) => change({ subjectIds })}
    />
  );
  const failure = problem && <p role="alert">選擇沒有存到帳號：{problem}</p>;

  if (view === 'compare') {
    const mode = (
      <SegmentedTabs
        label="比較內容"
        options={[
          { value: 'usage', label: '用量' },
          { value: 'cost', label: kind === 'electric' ? '電費' : '水費' },
        ]}
        value={compared}
        onChange={setCompared}
      />
    );
    return compared === 'cost' ? (
      <MonthCost key={kind} kind={kind} subjects={subjects} mode={mode} />
    ) : (
      <UsageComparison
        key={kind}
        kind={kind}
        selected={selected}
        totalId={selection.totalId}
        targets={
          <>
            {mode}
            {targets}
            {failure}
          </>
        }
      />
    );
  }

  return (
    <AnalysisSplit
      side={
        <>
          {view === 'usage' && (
            <label className="analysis__field">
              期間
              <select
                value={range}
                onChange={(event) =>
                  onRange(event.target.value as HistoryRange)
                }
              >
                {historyRanges.map(({ key: value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {targets}
          <label className="analysis__field">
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
          {failure}
        </>
      }
    >
      {!selected.length ? (
        <p className="panel">{noSubject}</p>
      ) : (
        <KeepContent
          loading={updating}
          placeholder={<LoadingBlock what="用量" minHeight={200} />}
        >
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
        </KeepContent>
      )}
    </AnalysisSplit>
  );
}
