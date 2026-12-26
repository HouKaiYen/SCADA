import { useQueries } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { MeterKind } from '@/features/equipment';
import { CompareBars, seriesColor } from '@/shared/charts';
import { KeepContent, LoadError, LoadingBlock } from '@/shared/ui';
import { periodUsageQuery } from '../api/analysis';
import { units, type Subject } from '../model/energy-analysis';
import {
  dayText,
  perDay,
  presets,
  segmentProblem,
  segmentText,
  usageChange,
  type LoadedSegment,
} from '../model/range-comparison';
import { AnalysisSplit } from './AnalysisSplit';
import { ChangeText } from './ChangeText';
import { format } from './format-amount';
import { SegmentPicker } from './SegmentPicker';
import { UsageTrend } from './UsageTrend';
import './range-comparison.css';

export const noSubject = '請勾選至少一個比較對象。';

/** 勾選的表在 2 到 4 段日期的用量比較。 */
export function UsageComparison({
  kind,
  selected,
  totalId,
  targets,
}: {
  kind: MeterKind;
  selected: readonly Subject[];
  totalId: string | null;
  /** 左側最上方的比較內容與對象 */
  targets: ReactNode;
}) {
  const [today] = useState(() => dayText(new Date()));
  const [segments, setSegments] = useState(() => presets(today)[0]!.segments);
  const valid = segments.flatMap((segment, index) =>
    segmentProblem(segment, today) ? [] : [{ segment, index }],
  );
  const ids = selected.map(({ id }) => id).sort();
  const queries = useQueries({
    queries: ids.length
      ? valid.map(({ segment }) => periodUsageQuery(kind, segment, ids))
      : [],
  });
  const failed = queries.find((query) => query.isError);
  const loaded: LoadedSegment[] = valid.flatMap((item, at) => {
    const items = queries[at]?.data;
    return items
      ? [{ ...item, usages: new Map(items.map((usage) => [usage.id, usage])) }]
      : [];
  });

  return (
    <AnalysisSplit
      side={
        <>
          {targets}
          <SegmentPicker
            segments={segments}
            today={today}
            onChange={setSegments}
          />
        </>
      }
    >
      {!selected.length ? (
        <p className="panel">{noSubject}</p>
      ) : failed ? (
        <LoadError
          what="用量"
          error={failed.error}
          onRetry={() => queries.forEach((query) => void query.refetch())}
        />
      ) : (
        <KeepContent
          loading={loaded.length < valid.length}
          placeholder={<LoadingBlock what="用量" minHeight={200} />}
        >
          {loaded.length > 0 && (
            <Result
              kind={kind}
              selected={selected}
              totalId={totalId}
              segments={loaded}
            />
          )}
        </KeepContent>
      )}
    </AnalysisSplit>
  );
}

function Result({
  kind,
  selected,
  totalId,
  segments,
}: {
  kind: MeterKind;
  selected: readonly Subject[];
  totalId: string | null;
  segments: readonly LoadedSegment[];
}) {
  const unit = units[kind].amount;
  const main = segments.find(({ index }) => index === 0);
  const lengths = new Set(
    segments.map(({ usages }) => [...usages.values()][0]?.days.length),
  );
  const uneven = lengths.size > 1;
  const incomplete = selected.filter(({ id }) =>
    segments.some(({ usages }) => {
      const usage = usages.get(id);
      return usage?.partial && usage.total !== null;
    }),
  );
  return (
    <div className="ranges__result">
      <section className="panel" aria-label="用量比較">
        <table className="analysis__table" aria-label="各表用量比較">
          <thead>
            <tr>
              <th>對象</th>
              {segments.map(({ segment, index }) => (
                <th key={segment.id}>
                  <span
                    className="analysis__swatch ranges__swatch"
                    style={{ background: seriesColor(index) }}
                  />
                  {segmentText(segment)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {selected.map(({ id, name }) => (
              <tr key={id}>
                <td>{name}</td>
                {segments.map(({ segment, index, usages }) => {
                  const usage = usages.get(id);
                  const base = main?.usages.get(id);
                  const daily = usage && perDay(usage);
                  const known = usage && usage.total !== null;
                  return (
                    <td key={segment.id} className="ranges__amount">
                      {known ? `${format(usage.total!)} ${unit}` : '無資料'}
                      {uneven && daily !== undefined && (
                        <small>
                          平均每天 {format(daily)} {unit}
                        </small>
                      )}
                      {index > 0 && known && base && (
                        <small>
                          第 1 段比它{' '}
                          <ChangeText value={usageChange(base, usage)} />
                        </small>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {uneven && (
          <p className="analysis__warn">各段天數不同，增減以平均每天計算。</p>
        )}
        {incomplete.length > 0 && (
          <p className="analysis__warn">
            {incomplete.map(({ name }) => name).join('、')}
            有一段是中途才開始有資料，增減僅供參考。
          </p>
        )}
      </section>
      <section className="panel" aria-label="用量長條圖">
        <CompareBars
          label="各表用量比較"
          categories={selected.map(({ name }) => name)}
          unit={unit}
          series={segments.map(({ segment, index, usages }) => ({
            name: segmentText(segment),
            values: selected.map(
              ({ id }) => usages.get(id)?.total ?? undefined,
            ),
            color: seriesColor(index),
          }))}
        />
      </section>
      <section className="panel ranges__trend" aria-label="走勢">
        <UsageTrend
          unit={unit}
          selected={selected}
          totalId={totalId}
          segments={segments}
        />
      </section>
    </div>
  );
}
