import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { siteInfo } from '@/features/equipment';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { DateField } from '@/shared/date-fields';
import { loadValues, recordedPointsQuery } from '../api/value-source';
import {
  pageSize,
  pickPoint,
  rangeProblem,
  recentDays,
  sampleText,
  type DayRange,
  type RecordedPoint,
} from '../model/value-records';
import './operation-log.css';

const ranges = [
  [1, '今天'],
  [7, '近 7 天'],
  [30, '近 30 天'],
] as const;

const timeText = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

/** 查詢溫度、壓力、水電表等數值點位保存的歷史；只查詢，不比較。 */
export function ValueRecords() {
  const points = useQuery(recordedPointsQuery);
  if (!points.data)
    return points.isError ? (
      <LoadError
        what="可查詢的數值"
        error={points.error}
        onRetry={() => void points.refetch()}
      />
    ) : (
      <LoadingBlock what="可查詢的數值" minHeight={200} />
    );
  if (points.data.length === 0)
    return (
      <p className="hint">
        目前沒有記錄中的數值。工程人員可在工程區的「資料儲存」選擇要記錄哪些數值。
      </p>
    );
  return <ValueSearch points={points.data} />;
}

function ValueSearch({ points }: { points: readonly RecordedPoint[] }) {
  const id = useId();
  const [picked, setPicked] = useState<{
    subsystem?: string;
    equipment?: string;
    point?: string;
  }>({});
  const [range, setRange] = useState(() => recentDays(7));
  const { equipment, equipmentId, choices, point } = pickPoint(points, picked);
  const problem = rangeProblem(range);
  const subsystems = siteInfo().enabledSubsystems.filter((item) =>
    points.some(({ subsystemId }) => subsystemId === item.id),
  );

  return (
    <div className="operation-log">
      <div className="filter-bar">
        {subsystems.length > 1 && (
          <span className="rule-field">
            <label htmlFor={`${id}-subsystem`}>子系統</label>
            <select
              id={`${id}-subsystem`}
              value={picked.subsystem ?? ''}
              onChange={(event) =>
                setPicked({ subsystem: event.target.value || undefined })
              }
            >
              <option value="">全部</option>
              {subsystems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </span>
        )}
        <span className="rule-field">
          <label htmlFor={`${id}-equipment`}>設備</label>
          <select
            id={`${id}-equipment`}
            value={equipmentId}
            onChange={(event) =>
              setPicked({
                subsystem: picked.subsystem,
                equipment: event.target.value,
              })
            }
          >
            {equipment.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </span>
        <span className="rule-field">
          <label htmlFor={`${id}-point`}>數值</label>
          <select
            id={`${id}-point`}
            value={point.id}
            onChange={(event) =>
              setPicked({
                ...picked,
                equipment: equipmentId,
                point: event.target.value,
              })
            }
          >
            {choices.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </span>
        {(['from', 'to'] as const).map((side) => (
          <span key={side} className="rule-field">
            <label htmlFor={`${id}-${side}`}>
              {side === 'from' ? '從' : '到'}
            </label>
            <DateField
              id={`${id}-${side}`}
              value={range[side]}
              onChange={(value) => setRange({ ...range, [side]: value })}
            />
          </span>
        ))}
        {ranges.map(([days, name]) => (
          <button
            key={days}
            type="button"
            onClick={() => setRange(recentDays(days))}
          >
            {name}
          </button>
        ))}
      </div>
      {!point.recording && (
        <p className="hint">這個數值已停止記錄，只能查到先前保存的資料。</p>
      )}
      {problem ? (
        <p role="alert">{problem}</p>
      ) : (
        <ValueTable point={point} range={range} />
      )}
    </div>
  );
}

function ValueTable({
  point,
  range,
}: {
  point: RecordedPoint;
  range: DayRange;
}) {
  const list = useInfiniteQuery({
    queryKey: ['point-values', point.id, range],
    queryFn: ({ pageParam }) => loadValues(point.id, range, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) =>
      page.length === pageSize ? page.at(-1)!.sampledAt : undefined,
    // 換日期時保留舊內容；換點位時不可把別的點位的數值掛在新點位下
    placeholderData: (previous, query) =>
      query?.queryKey[1] === point.id ? previous : undefined,
  });
  if (!list.data)
    return list.isError ? (
      <LoadError
        what="數值紀錄"
        error={list.error}
        onRetry={() => void list.refetch()}
      />
    ) : (
      <LoadingBlock what="數值紀錄" minHeight={200} />
    );
  const shown = list.data.pages.flat();

  return (
    <>
      <p className="operation-log__count" aria-live="polite">
        {list.hasNextPage
          ? `已列出 ${shown.length} 筆，還有更早的紀錄`
          : `共 ${shown.length} 筆`}
      </p>
      <div className="list-scroll">
        <table className="operation-log__table">
          <thead>
            <tr>
              <th scope="col">時間</th>
              <th scope="col">{point.name}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((sample) => (
              <tr key={sample.sampledAt}>
                <td data-label="時間">
                  <time dateTime={sample.sampledAt}>
                    {timeText(sample.sampledAt)}
                  </time>
                </td>
                <td data-label={point.name}>
                  {sampleText(sample, point.unit)}
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={2}>這段日期沒有保存的紀錄。</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {list.hasNextPage && (
        <button
          type="button"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          {list.isFetchingNextPage ? '讀取中…' : '載入更早的紀錄'}
        </button>
      )}
    </>
  );
}
