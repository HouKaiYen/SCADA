import { panelRects, plotMargin, type Range } from './axis';
import { chartTheme, seriesColor } from './chart-theme';
import { escapeHtml, formatNumber, type Panel } from './trend-data';
import type { TrendSeries } from './trend-types';

type OptionInput = {
  readonly panels: readonly Panel[];
  readonly chartHeight: number;
  readonly x: Range;
  readonly ys: readonly Range[];
  readonly timeLabels?: number[];
  /** 提示框與軸標籤在繪製當下才讀，拿到最新資料 */
  readonly latest: () => {
    readonly series: readonly TrendSeries[];
    readonly formatTime: (time: number) => string;
  };
};

/** 整張圖表的 ECharts 設定。 */
export function trendOption({
  panels,
  chartHeight,
  x,
  ys,
  timeLabels,
  latest,
}: OptionInput) {
  const rects = panelRects(chartHeight, panels.length);
  const lastPanel = panels.length - 1;
  const metas = panels.flatMap((panel, panelIndex) =>
    panel.series.map((item) => ({ item, panelIndex, panel })),
  );
  return {
    animation: false,
    grid: rects.map((rect) => ({
      left: plotMargin.left,
      right: plotMargin.right,
      top: rect.top,
      height: rect.height,
    })),
    tooltip: {
      trigger: 'axis',
      confine: true,
      padding: 0,
      borderWidth: 0,
      backgroundColor: 'transparent',
      extraCssText: 'box-shadow: none;',
      axisPointer: {
        type: 'line',
        lineStyle: { color: chartTheme.axis, width: 1 },
        link: [{ xAxisIndex: 'all' }],
      },
      formatter: (params: unknown) => {
        const [first] = params as { value: [number, number] }[];
        if (!first) return '';
        const time = first.value[0];
        // 提示框每次都讀最新資料，即時更新後內容才會正確
        const current = latest().series;
        const rows = current
          .map((item) => {
            const point = item.points.find((each) => each.time === time);
            if (point === undefined) return '';
            const row = (value: number | null, label: string) =>
              `<div><span class="chart-tooltip__key" style="background:${seriesColor(item.colorIndex)}"></span><strong>${formatNumber(value, item.digits ?? 1)} ${value === null ? '' : escapeHtml(item.unit)}</strong><span>${escapeHtml(label)}</span></div>`;
            return (
              row(point.value, item.label) +
              (item.band
                ? row(point.low ?? null, '最低') +
                  row(point.high ?? null, '最高')
                : '')
            );
          })
          .join('');
        const events = current
          .flatMap((item) =>
            (item.events ?? []).filter((event) => event.time === time),
          )
          .map(
            (event) =>
              `<div class="chart-tooltip__event"><span class="chart-tooltip__dot" style="background:${seriesColor(event.colorIndex)}"></span><strong>${escapeHtml(event.label)}</strong>${event.detail ? `<small>${escapeHtml(event.detail)}</small>` : ''}</div>`,
          )
          .join('');
        return `<div class="chart-tooltip"><small>${latest().formatTime(time)}</small>${rows}${events}</div>`;
      },
    },
    xAxis: panels.map((_, index) => ({
      type: 'time',
      gridIndex: index,
      min: x.min,
      max: x.max,
      axisLine: { lineStyle: { color: chartTheme.axis } },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: {
        show: index === lastPanel,
        color: chartTheme.text.muted,
        fontSize: chartTheme.fontSize,
        hideOverlap: true,
        customValues: timeLabels,
        formatter: (value: number) => latest().formatTime(value),
      },
    })),
    yAxis: panels.map((panel, index) => ({
      type: 'value',
      gridIndex: index,
      min: ys[index].min,
      max: ys[index].max,
      // 單位放在圖層左上方；沒有單位時改用數據名稱
      name: panel.unit || panel.series[0].label,
      nameLocation: 'end',
      nameGap: 6,
      nameTextStyle: {
        color: chartTheme.text.secondary,
        fontSize: chartTheme.fontSize,
        align: 'left',
      },
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: chartTheme.grid } },
      axisLabel: {
        color: chartTheme.text.muted,
        fontSize: chartTheme.fontSize,
        formatter: (value: number) =>
          value.toLocaleString('en-US', { maximumFractionDigits: 2 }),
      },
    })),
    series: metas.flatMap(({ item, panelIndex, panel }) => {
      const color = seriesColor(item.colorIndex);
      const data = item.points.map(({ time, value }) => [time, value]);
      const base = {
        name: item.label,
        xAxisIndex: panelIndex,
        yAxisIndex: panelIndex,
        data,
      };
      const main =
        item.form === 'column'
          ? {
              ...base,
              type: 'bar',
              barMaxWidth: chartTheme.barMaxSize,
              itemStyle: {
                color,
                borderRadius: [
                  chartTheme.barRadius,
                  chartTheme.barRadius,
                  0,
                  0,
                ],
              },
            }
          : {
              ...base,
              type: 'line',
              connectNulls: item.connect ?? false,
              symbol: item.markers === true ? 'circle' : undefined,
              showAllSymbol: item.markers === true ? true : 'auto',
              // 未指定時，連線圖只標記沒有其他資料可連的單點
              showSymbol:
                item.markers ??
                (item.connect
                  ? item.points.filter(({ value }) => value !== null).length ===
                    1
                  : item.points.some(({ value }) => value === null)),
              symbolSize: chartTheme.marker * 2,
              lineStyle: { width: chartTheme.lineWidth, color },
              itemStyle: {
                color,
                borderColor: chartTheme.surface,
                borderWidth: 2,
              },
              markLine: item.references?.length
                ? {
                    silent: true,
                    symbol: 'none',
                    data: item.references.map((reference) => ({
                      yAxis: reference.value,
                      lineStyle: {
                        color: seriesColor(reference.colorIndex),
                        width: 1.5,
                        type: 'solid',
                      },
                      label: {
                        // 文字用文字色，線的顏色負責區分
                        formatter: `${reference.label} ${formatNumber(reference.value, item.digits ?? 1)}`,
                        position: 'insideEndTop',
                        color: chartTheme.text.secondary,
                        fontSize: chartTheme.fontSize,
                      },
                    })),
                  }
                : undefined,
              markPoint: item.events?.length
                ? {
                    silent: true,
                    symbol: 'circle',
                    symbolSize: chartTheme.marker * 2 + 2,
                    data: item.events.map((event) => ({
                      coord: [event.time, event.value],
                      itemStyle: {
                        color: seriesColor(event.colorIndex),
                        borderColor: chartTheme.surface,
                        borderWidth: 2,
                      },
                      label: { show: false },
                    })),
                  }
                : undefined,
              // 一個圖層只有一條線時才加淡色面積，多條線重疊會混濁
              ...(panel.series.length === 1 && !item.band
                ? { areaStyle: { color, opacity: chartTheme.areaOpacity } }
                : {}),
            };
      return item.band ? [...bandSeries(item, panelIndex), main] : [main];
    }),
  };
}

/** 最低到最高的範圍：看不見的下緣疊上差值，只有差值鋪色；沒有資料處兩者一起斷開。 */
function bandSeries(item: TrendSeries, panelIndex: number) {
  const layer = (data: (number | null)[][]) => ({
    type: 'line',
    xAxisIndex: panelIndex,
    yAxisIndex: panelIndex,
    // 負值也要往上疊
    stack: `${item.id}-band`,
    stackStrategy: 'all',
    symbol: 'none',
    silent: true,
    lineStyle: { opacity: 0 },
    data,
  });
  return [
    layer(item.points.map(({ time, low }) => [time, low ?? null])),
    {
      ...layer(
        item.points.map(({ time, low, high }) => [
          time,
          low == null || high == null ? null : high - low,
        ]),
      ),
      areaStyle: { color: seriesColor(item.colorIndex), opacity: 0.18 },
    },
  ];
}
