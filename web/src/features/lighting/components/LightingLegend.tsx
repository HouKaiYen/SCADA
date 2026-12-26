import { PlanLegend } from '@/shared/floor-plan';
import './lighting-legend.css';

const ranges = [
  { mark: 'lit', label: '已開啟' },
  { mark: 'off', label: '已關閉' },
  { mark: 'offline', label: '離線' },
  { mark: 'range', label: '正在查看的控制範圍' },
];

/** 照明圖面的圖例：圖面上是燈具範圍而不是設備圖示，以相同顏色與線條的色塊說明。 */
export function LightingLegend() {
  return (
    <PlanLegend
      items={ranges.map(({ mark, label }) => ({
        symbol: (
          <span
            className="lighting-legend"
            data-mark={mark}
            aria-hidden="true"
          />
        ),
        label,
      }))}
    />
  );
}
