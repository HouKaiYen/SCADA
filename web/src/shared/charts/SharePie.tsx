import { useEffect, useRef } from 'react';
import { chartTheme, seriesColor } from './chart-theme';
import { echarts } from './echarts-setup';
import { shareTooltip, type ShareTip } from './share-tooltip';
import './charts.css';

export type ShareSlice = {
  readonly label: string;
  readonly value: number;
  readonly color?: string;
};

/**
 * 佔比圓餅：環圈加外側標籤（名稱與百分比），滑過顯示數值。
 * 「其他」固定用中性色；顏色依序指派，與同頁長條圖一致時由呼叫端傳入 colorOf。
 */
export function SharePie({
  slices,
  label,
  unit,
  colorOf,
  height = 280,
}: {
  readonly slices: readonly ShareSlice[];
  readonly label: string;
  readonly unit: string;
  readonly colorOf?: (label: string, index: number) => string;
  readonly height?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const total = slices.reduce((sum, { value }) => sum + value, 0);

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
    echarts.getInstanceByDom(element)?.setOption(
      {
        animation: false,
        tooltip: {
          trigger: 'item',
          formatter: (slice: unknown) => shareTooltip(slice as ShareTip, unit),
        },
        series: [
          {
            type: 'pie',
            radius: ['42%', '68%'],
            itemStyle: { borderColor: chartTheme.surface, borderWidth: 2 },
            label: {
              color: chartTheme.text.secondary,
              fontSize: chartTheme.fontSize,
              formatter: '{b}\n{d}%',
            },
            labelLine: { lineStyle: { color: chartTheme.axis } },
            data: slices
              .filter(({ value }) => value > 0)
              .map(({ label: name, value, color }, index) => ({
                name,
                value,
                itemStyle: {
                  color:
                    color ??
                    (name === '其他'
                      ? chartTheme.neutral
                      : (colorOf?.(name, index) ?? seriesColor(index))),
                },
              })),
          },
        ],
      },
      true,
    );
  }, [slices, unit, colorOf]);

  return (
    <div
      ref={box}
      className="chart"
      role="img"
      aria-label={`${label}：${slices
        .map(
          ({ label: name, value }) =>
            `${name} ${total > 0 ? ((value / total) * 100).toFixed(1) : 0}%`,
        )
        .join('、')}`}
      style={{ height }}
    />
  );
}
