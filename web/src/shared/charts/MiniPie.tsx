import { useEffect, useRef } from 'react';
import { chartTheme } from './chart-theme';
import { echarts } from './echarts-setup';
import './charts.css';

export type PieSlice = {
  readonly label: string;
  readonly value: number;
  readonly color: string;
};

/**
 * 小圓餅：表格列內的組成比例，例如設備的運轉／過載／離線時間。
 * 不顯示標籤，滑過也不顯示數值；圖例與數字由所在畫面提供。
 */
export function MiniPie({
  slices,
  label,
  size = 56,
}: {
  readonly slices: readonly PieSlice[];
  /** 無障礙名稱，例如「冰水主機 時間分布」 */
  readonly label: string;
  readonly size?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const total = slices.reduce((sum, { value }) => sum + value, 0);
  const percent = (value: number) =>
    total > 0 ? `${((value / total) * 100).toFixed(1)}%` : '—';

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const instance = echarts.init(element);
    return () => instance.dispose();
  }, []);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    echarts.getInstanceByDom(element)?.setOption(
      {
        animation: false,
        series: [
          {
            type: 'pie',
            radius: '92%',
            // 只看比例：滑過不顯示數值也不反白
            silent: true,
            label: { show: false },
            labelLine: { show: false },
            // 區塊之間用 2px 底色隔開
            itemStyle: { borderColor: chartTheme.surface, borderWidth: 2 },
            data: slices
              .filter(({ value }) => value > 0)
              .map(({ label: name, value, color }) => ({
                name,
                value,
                itemStyle: { color },
              })),
          },
        ],
      },
      true,
    );
  }, [slices]);

  return (
    <div
      ref={box}
      className="mini-pie"
      role="img"
      aria-label={`${label}：${slices
        .map(({ label: name, value }) => `${name} ${percent(value)}`)
        .join('、')}`}
      style={{ width: size, height: size }}
    />
  );
}
