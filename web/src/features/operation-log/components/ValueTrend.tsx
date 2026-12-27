import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ExportButton, exportSheet } from '@/features/record-export';
import { TrendChart } from '@/shared/charts';
import { PeriodNav } from '@/shared/date-fields';
import { dateKey, periodText, type Period } from '@/shared/lib';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { trendQuery } from '../api/value-source';
import { trendColumns } from '../model/value-columns';
import { pickPoint, type RecordedPoint } from '../model/value-records';
import {
  trendPeriodNames,
  trendPick,
  trendSeries,
  trendTimeText,
  valueText,
} from '../model/value-trend';
import { ValuePointFields, type PointFieldsProps } from './ValuePointFields';
import { useFillHeight } from '../hooks/use-fill-height';
import './value-trend.css';

/** 單一點位的日、月、年趨勢曲線：左邊選、右邊看。 */
export function ValueTrend({ points, picked, onPick }: PointFieldsProps) {
  const [when, setWhen] = useState<{ period: Period; date: string }>(() => ({
    period: 'day',
    date: dateKey(new Date()),
  }));
  const shown = trendPick(points, picked);
  const { point } = pickPoint(points, shown);

  return (
    <div className="value-trend">
      <div className="value-trend__side">
        <ValuePointFields points={points} picked={shown} onPick={onPick} />
        <PeriodNav names={trendPeriodNames} {...when} onChange={setWhen} />
      </div>
      <TrendPanel point={point} {...when} />
    </div>
  );
}

function TrendPanel({
  point,
  period,
  date,
}: {
  point: RecordedPoint;
  period: Period;
  date: string;
}) {
  const { attach, height, plotHeight } = useFillHeight();
  const trend = useQuery(trendQuery(point.id, period, date));
  const data = trend.data;
  const summary = data?.summary;

  return (
    <div className="value-trend__main">
      <div className="value-trend__head">
        <h3>
          {point.equipmentName}｜{point.name}｜{periodText(period, date)}
        </h3>
        <ExportButton
          content="value-trend"
          empty={!!data && !data.summary}
          load={async ({ at }) => {
            const shown =
              data ?? (await trend.refetch({ throwOnError: true })).data;
            return [
              exportSheet(
                '數值曲線',
                trendColumns(point),
                shown?.points.filter(({ time }) => time < at.getTime()) ?? [],
              ),
            ];
          }}
        />
      </div>
      {!point.recording && (
        <p className="hint">這個數值已停止記錄，只能查到先前保存的資料。</p>
      )}
      <dl className="value-trend__summary">
        {(
          [
            ['最低', summary?.min],
            ['平均', summary?.avg],
            ['最高', summary?.max],
          ] as const
        ).map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value === undefined ? '—' : valueText(value, point.unit)}</dd>
          </div>
        ))}
      </dl>
      <div ref={attach} className="value-trend__chart" style={{ height }}>
        {!data ? (
          trend.isError ? (
            <LoadError
              what="曲線"
              error={trend.error}
              onRetry={() => void trend.refetch()}
            />
          ) : (
            <LoadingBlock what="曲線" minHeight={200} />
          )
        ) : data.summary ? (
          <TrendChart
            key={`${point.id}-${period}-${date}`}
            height={plotHeight}
            series={trendSeries(data.points, point.unit)}
            formatTime={(time) => trendTimeText(period, time)}
          />
        ) : (
          <p className="value-trend__empty">{data.emptyReason}</p>
        )}
      </div>
    </div>
  );
}
