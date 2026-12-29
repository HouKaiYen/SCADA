import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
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
import { usageRanges, type UsageRange } from '../model/meter-history';
import { meterColors } from '../model/meter-colors';
import { AnalysisSplit } from './AnalysisSplit';
import { MonthCost } from './MonthCost';
import { MonthPicker } from './MonthPicker';
import { ShareView } from './ShareSection';
import { SubjectPicker } from './SubjectPicker';
import { TariffSection } from './TariffSection';
import { noSubject, UsageComparison } from './UsageComparison';
import { UsageDateRangeFields } from './UsageDateRangeFields';
import { WaterTariffSection } from './WaterTariffSection';
import './energy-analysis.css';

type Props = {
  kind: MeterKind;
  settings: EnergySettings;
  view: Exclude<AnalysisView, 'cards'>;
  engineering?: boolean;
};

type UsageSelection = UsageRange | 'custom';
type CustomDates = { readonly from: string; readonly to: string };

function dateKey(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function customDateError({ from, to }: CustomDates) {
  if (!from || !to) return '請選擇開始與結束日期。';
  if (from > to) return '開始日期不可晚於結束日期。';
  if (to > dateKey()) return '結束日期不可晚於今天。';
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if ((end - start) / 86_400_000 + 1 > 366) return '日期區間不可超過 366 天。';
  return null;
}

/** 電表、水表分頁底下的分析內容（卡片以外的四種）。 */
export function EnergyAnalysis({
  kind,
  view,
  settings,
  engineering = false,
}: Props) {
  const [range, setRange] = useState<UsageSelection>('month');
  const [customDates, setCustomDates] = useState<CustomDates>({
    from: '',
    to: '',
  });
  const [query, setQuery] = useState<{
    range: UsageRange;
    dates?: CustomDates;
  }>({ range: 'month' });
  const [month, setMonth] = useState<string>();
  const live = view === 'live';
  const customError = range === 'custom' ? customDateError(customDates) : null;
  // 期間只影響用量分析
  const usages = useQuery(
    meterUsagesQuery(
      kind,
      view === 'usage' ? query.range : 'day',
      live,
      view === 'usage' ? query.dates : undefined,
    ),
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
      order={settings.orders[kind].equipmentIds}
      range={range}
      customDates={customDates}
      customError={customError}
      onRange={(next) => {
        setRange(next);
        if (next !== 'custom') setQuery({ range: next });
      }}
      onCustomDate={(field, value) => {
        const next = { ...customDates, [field]: value };
        setCustomDates(next);
        if (!customDateError(next)) setQuery({ range: 'month', dates: next });
      }}
      updating={usages.isPlaceholderData}
    />
  );
}

function Comparison({
  kind,
  view,
  subjects,
  order,
  range,
  customDates,
  customError,
  onRange,
  onCustomDate,
  updating,
}: {
  kind: MeterKind;
  view: 'usage' | 'live' | 'compare';
  subjects: readonly Subject[];
  order: readonly string[];
  range: UsageSelection;
  customDates: CustomDates;
  customError: string | null;
  onRange: (range: UsageSelection) => void;
  onCustomDate: (field: 'from' | 'to', value: string) => void;
  /** 換了期間，新資料還沒讀到 */
  updating: boolean;
}) {
  const { loading, selection, problem, change } = useComparison(kind, subjects);
  const [compared, setCompared] = useState<'usage' | 'cost'>('usage');
  const unit = units[kind];

  const colorOf = meterColors(
    subjects.filter(({ virtual }) => virtual),
    subjects.filter(({ virtual }) => !virtual),
    order,
  );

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
                  onRange(event.target.value as UsageSelection)
                }
              >
                {usageRanges.map(({ key: value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
                <option value="custom">自訂日期</option>
              </select>
            </label>
          )}
          {view === 'usage' && range === 'custom' && (
            <UsageDateRangeFields
              dates={customDates}
              today={dateKey()}
              error={customError}
              onChange={onCustomDate}
            />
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
                ? `${unit.amountName}（${
                    range === 'custom'
                      ? `${customDates.from} 至 ${customDates.to}`
                      : usageRanges.find(({ key: value }) => value === range)!
                          .label
                  }）`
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
