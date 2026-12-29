import { useEffect, useMemo, useRef, useState } from 'react';
import { minChartHeight, type Range } from './axis';
import { createTrendController } from './trend-controller';
import { panelsOf } from './trend-data';
import type { TrendSeries } from './trend-types';
import { TrendLegend, TrendLiveStatus, TrendTable } from './TrendChartParts';
import './charts.css';

type Props = {
  /** 所有數據共用同一條時間軸；單位不同的數據自動分成上下的圖層，不使用雙 Y 軸 */
  readonly series: readonly TrendSeries[];
  /** 軸與提示框的時間格式 */
  readonly formatTime: (time: number) => string;
  /** 有固定資料間隔時，以該間隔（毫秒）對齊時間刻度。 */
  readonly timeStep?: number;
  /** 歷史視窗以最新資料縮放 X 軸、以可見中位數縮放 Y 軸，並沿單軸拖曳平移。 */
  readonly historyNavigation?: boolean;
  /** 圖表區的建議高度；圖層多時會自動加高 */
  readonly height?: number;
  /** 檢視範圍是否被使用者改過（縮放、平移）；還原為自動時回報 false */
  readonly onCustomChange?: (custom: boolean) => void;
  /** 使用者縮放或平移後顯示的時間範圍；還原為自動時為 undefined */
  readonly onRangeChange?: (range: Range | undefined) => void;
  /** 即時更新狀態：顯示更新時間與暫停鈕；資料更新時保留使用者的縮放與平移 */
  readonly live?: {
    readonly updatedAt: number;
    readonly paused: boolean;
    readonly onTogglePause: () => void;
  };
};

/**
 * 趨勢圖（Apache ECharts）。
 * 互動由本元件處理（ECharts 只負責繪製），範圍直接用實際的時間與數值：
 * - 繪圖區：拖曳移動圖表（可拖出資料範圍）、滾輪縮放時間軸、Ctrl＋滾輪縮放該圖層的 Y 軸
 * - 滑鼠在 Y／X 軸數字區：滾輪或拖曳，縮放該軸
 * - 雙擊或按「自動」還原
 * 自動範圍：時間軸顯示全部資料，Y 軸依可見資料取整且從 0 起。
 */
export function TrendChart({
  series,
  formatTime,
  timeStep,
  historyNavigation,
  height = 280,
  onCustomChange,
  onRangeChange,
  live,
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const panels = useMemo(() => panelsOf(series), [series]);
  const chartHeight = Math.max(height, minChartHeight(panels.length));
  const count = series[0]?.points.length ?? 0;

  const [controller] = useState(() =>
    createTrendController({
      formatTime,
      timeStep,
      historyNavigation,
      onCustomChange,
      onRangeChange,
      panels,
      series,
    }),
  );
  useEffect(() => {
    controller.update({
      formatTime,
      timeStep,
      historyNavigation,
      onCustomChange,
      onRangeChange,
      panels,
      series,
    });
  });
  useEffect(() => {
    if (box.current) return controller.mount(box.current);
  }, [controller]);
  useEffect(() => {
    controller.apply(series, panels, chartHeight);
  }, [controller, series, panels, chartHeight, timeStep]);

  return (
    <figure className="chart">
      <div className="chart__axes">
        {(series.length > 1 || series.some(({ band }) => band)) && (
          <TrendLegend series={series} />
        )}
        {live && <TrendLiveStatus live={live} />}
        <button type="button" onClick={controller.reset}>
          自動
        </button>
      </div>
      <div
        ref={box}
        className="chart__plot"
        role="img"
        aria-label={`趨勢圖：${series.map(({ label }) => label).join('、')}，共 ${count} 筆`}
        style={{ height: chartHeight }}
      />
      <p className="chart__hint">
        {historyNavigation
          ? '水平或垂直拖曳可單軸平移 · X 軸縮放固定最新資料，Y 軸縮放固定可見資料的中位數 · 雙擊或按「自動」還原'
          : '拖曳移動圖表 · 滾輪縮放 · 在 X／Y 軸數字區滾輪或拖曳可縮放該軸 · 雙擊或按「自動」還原'}
      </p>
      <TrendTable series={series} formatTime={formatTime} />
    </figure>
  );
}
