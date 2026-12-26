import { Fragment } from 'react';
import { seriesColor } from './chart-theme';
import { formatNumber } from './trend-data';
import type { TrendSeries } from './trend-types';

export function TrendLegend({
  series,
}: {
  readonly series: readonly TrendSeries[];
}) {
  return (
    <ul className="chart__legend" aria-label="圖例">
      {series.map((item) => (
        <Fragment key={item.id}>
          <li>
            <span
              className="chart__legend-key"
              style={{ background: seriesColor(item.colorIndex) }}
              aria-hidden="true"
            />
            {item.label}
            {item.unit && <small>（{item.unit}）</small>}
          </li>
          {item.band && (
            <li>
              <span
                className="chart__legend-key chart__legend-key--band"
                style={{ background: seriesColor(item.colorIndex) }}
                aria-hidden="true"
              />
              {item.band}
            </li>
          )}
        </Fragment>
      ))}
    </ul>
  );
}

export function TrendLiveStatus({
  live,
}: {
  readonly live: {
    readonly updatedAt: number;
    readonly paused: boolean;
    readonly onTogglePause: () => void;
  };
}) {
  return (
    <span className="chart__live" data-paused={live.paused || undefined}>
      <span className="chart__live-dot" aria-hidden="true" />
      {live.paused ? '已暫停' : '即時'} ·{' '}
      {new Date(live.updatedAt).toLocaleTimeString('zh-TW', {
        hour12: false,
      })}
      <button type="button" onClick={live.onTogglePause}>
        {live.paused ? '繼續' : '暫停'}
      </button>
    </span>
  );
}

/** 有範圍的數據多列出最低與最高。 */
const columnsOf = ({ label, band }: TrendSeries) =>
  [
    ['value', label],
    ...(band
      ? ([
          ['low', '最低'],
          ['high', '最高'],
        ] as const)
      : []),
  ] as const;

export function TrendTable({
  series,
  formatTime,
}: {
  readonly series: readonly TrendSeries[];
  readonly formatTime: (time: number) => string;
}) {
  return (
    <details className="chart__table">
      <summary>表格檢視</summary>
      <div className="chart__table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">時間</th>
              {series.flatMap((item) =>
                columnsOf(item).map(([key, label]) => (
                  <th scope="col" key={`${item.id}-${key}`}>
                    {label}
                    {item.unit && `（${item.unit}）`}
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {(series[0]?.points ?? []).map(({ time }, row) => (
              <tr key={time}>
                <th scope="row">{formatTime(time)}</th>
                {series.flatMap((item) =>
                  columnsOf(item).map(([key]) => (
                    <td key={`${item.id}-${key}`}>
                      {formatNumber(item.points[row]?.[key], item.digits ?? 1)}
                    </td>
                  )),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
