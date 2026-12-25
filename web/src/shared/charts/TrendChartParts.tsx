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
        <li key={item.id}>
          <span
            className="chart__legend-key"
            style={{ background: seriesColor(item.colorIndex) }}
            aria-hidden="true"
          />
          {item.label}
          {item.unit && <small>（{item.unit}）</small>}
        </li>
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
              {series.map((item) => (
                <th scope="col" key={item.id}>
                  {item.label}
                  {item.unit && `（${item.unit}）`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(series[0]?.points ?? []).map(({ time }, row) => (
              <tr key={time}>
                <th scope="row">{formatTime(time)}</th>
                {series.map((item) => (
                  <td key={item.id}>
                    {formatNumber(item.points[row]?.value, item.digits ?? 1)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
