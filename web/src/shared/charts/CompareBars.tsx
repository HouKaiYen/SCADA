import { useEffect, useRef } from 'react';
import { chartTheme, seriesColor } from './chart-theme';
import { echarts } from './echarts-setup';
import './charts.css';

export type BarSeries = {
  readonly name: string;
  /** 與 categories 同順序；undefined 表示沒有資料 */
  readonly values: readonly (number | undefined)[];
  readonly color?: string;
  /** 每個項目各自的顏色（單一系列時與圓餅同色） */
  readonly colors?: readonly string[];
};

/** 橫向長條：各項目並排比較數值，可放多個系列（例如本期與基準期）。 */
export function CompareBars({
  categories,
  series,
  unit,
  label,
}: {
  readonly categories: readonly string[];
  readonly series: readonly BarSeries[];
  readonly unit: string;
  readonly label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const rowHeight = 22 + series.length * 18;
  const height = Math.max(categories.length * rowHeight + 60, 160);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const instance = echarts.init(element);
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(element);
    return () => {
      observer.disconnect();
      instance.dispose();
    };
  }, []);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const format = (value: number) =>
      value.toLocaleString('en-US', { maximumFractionDigits: 1 });
    echarts.getInstanceByDom(element)?.setOption(
      {
        animation: false,
        grid: {
          left: 8,
          right: 64,
          top: series.length > 1 ? 32 : 8,
          bottom: 24,
          containLabel: true,
        },
        legend:
          series.length > 1
            ? {
                top: 0,
                left: 0,
                textStyle: { color: chartTheme.text.secondary },
              }
            : undefined,
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          valueFormatter: (value: number | undefined) =>
            value === undefined ? '無資料' : `${format(value)} ${unit}`,
        },
        xAxis: {
          type: 'value',
          name: unit,
          nameTextStyle: { color: chartTheme.text.muted },
          axisLabel: { color: chartTheme.text.muted },
          splitLine: { lineStyle: { color: chartTheme.grid } },
        },
        yAxis: {
          type: 'category',
          inverse: true,
          data: categories,
          axisLabel: { color: chartTheme.text.primary },
          axisLine: { lineStyle: { color: chartTheme.axis } },
          axisTick: { show: false },
        },
        series: series.map(({ name, values, color, colors }, index) => ({
          type: 'bar',
          name,
          data: values.map((value, item) => ({
            value: value ?? null,
            itemStyle: colors?.[item] ? { color: colors[item] } : undefined,
          })),
          barMaxWidth: chartTheme.barMaxSize,
          itemStyle: {
            color: color ?? seriesColor(index),
            borderRadius: [0, chartTheme.barRadius, chartTheme.barRadius, 0],
          },
          label: {
            show: true,
            position: 'right',
            color: chartTheme.text.secondary,
            formatter: ({ value }: { value: number | null }) =>
              value === null ? '無資料' : format(value),
          },
        })),
      },
      true,
    );
  }, [categories, series, unit]);

  return (
    <div
      ref={box}
      className="chart"
      role="img"
      aria-label={label}
      style={{ height }}
    />
  );
}
