import {
  alignedTimeLabels,
  autoRange,
  fitRange,
  sameRange,
  type Range,
} from './axis';
import { echarts } from './echarts-setup';
import { extentOf, latestTimeOf, type Panel } from './trend-data';
import { attachTrendInteraction } from './trend-interaction';
import { trendOption } from './trend-option';
import type { TrendSeries } from './trend-types';

type Latest = {
  readonly formatTime: (time: number) => string;
  readonly timeStep?: number;
  readonly historyNavigation?: boolean;
  readonly onCustomChange?: (custom: boolean) => void;
  readonly onRangeChange?: (range: Range | undefined) => void;
  readonly panels: readonly Panel[];
  readonly series: readonly TrendSeries[];
};

/** 使用者調整過的範圍；未設定（undefined）代表自動。 */
type View = {
  x?: Range;
  /** held 是移動時間軸時保持的範圍，可見資料超出時仍會放大 */
  ys: ((Range & { held?: boolean }) | undefined)[];
  followLatest?: boolean;
};

/** 圖表實例與檢視範圍；範圍直接用實際的時間與數值。 */
export function createTrendController(initial: Latest) {
  let chart: ReturnType<typeof echarts.init> | undefined;
  let view: View = { ys: [] };
  let reported = false;
  let reportedX: Range | undefined;
  // 上一次建構圖表的結構與資料範圍：結構沒變時只更新資料，保留使用者的檢視範圍
  let built = '';
  let prevFull: Range | undefined;
  let previousTime: number | undefined;
  let previousStep: number | undefined;
  // 事件處理與格式函式讀取最新值，不因函式換新而重建圖表
  let latest = initial;

  /** 目前實際顯示的範圍：使用者調整過的用調整值，否則自動。 */
  const effective = () => {
    const { panels: current, series: all, timeStep } = latest;
    const { full } = extentOf(all, timeStep);
    const x = view.x ?? full;
    const origin = all[0]?.points[0]?.time;
    const timeLabels =
      timeStep === undefined || origin === undefined
        ? undefined
        : alignedTimeLabels(x, origin, timeStep);
    const ys = current.map((panel, index) => {
      const manual = view.ys[index];
      if (manual && !manual.held) return manual;
      const visible = panel.series.flatMap((item) => [
        ...item.points
          .filter(({ time }) => time >= x.min && time <= x.max)
          .flatMap(({ value, low, high }) => [value, low, high])
          .filter((value) => typeof value === 'number'),
        ...(item.references ?? []).map(({ value }) => value),
      ]);
      const fit = panel.series.every((item) => item.fit);
      const auto = (fit ? fitRange : autoRange)(visible);
      if (!manual || visible.length === 0) return manual ?? auto;
      return {
        min: Math.min(...visible) < manual.min ? auto.min : manual.min,
        max: Math.max(...visible) > manual.max ? auto.max : manual.max,
      };
    });
    return { x, ys, full, timeLabels };
  };

  /** 自訂狀態或時間範圍改變時回報。 */
  const report = () => {
    const custom = view.x !== undefined || view.ys.some(Boolean);
    if (custom !== reported) {
      reported = custom;
      latest.onCustomChange?.(custom);
    }
    if (view.x !== reportedX) {
      reportedX = view.x;
      latest.onRangeChange?.(view.x);
    }
  };

  /** 把範圍同步到圖表，並回報是否為自訂。 */
  const render = () => {
    const { x, ys, timeLabels } = effective();
    chart?.setOption({
      xAxis: ys.map(() => ({
        min: x.min,
        max: x.max,
        axisLabel: { customValues: timeLabels },
      })),
      yAxis: ys.map((y) => ({ min: y.min, max: y.max })),
    });
    report();
  };

  const reset = () => {
    view = { ys: latest.panels.map(() => undefined) };
    render();
  };

  /** 更新時間軸範圍；回到全範圍時視為自動。 */
  const setX = (next: Range, followLatest = false) => {
    const { full } = extentOf(latest.series, latest.timeStep);
    view = {
      ...view,
      x: sameRange(next, full) ? undefined : next,
      followLatest,
    };
  };
  const setY = (panel: number, next: Range) => {
    const ys = [...view.ys];
    ys[panel] = next;
    view = { ...view, ys };
  };

  const holdY = (ranges: readonly Range[]) => {
    view = {
      ...view,
      ys: ranges.map(
        (range, index) => view.ys[index] ?? { ...range, held: true },
      ),
    };
  };

  return {
    update(next: Latest) {
      latest = next;
    },
    reset,
    /** 建立圖表並掛上互動；回傳釋放函式。 */
    mount(element: HTMLDivElement) {
      const instance = echarts.init(element);
      chart = instance;
      const observer = new ResizeObserver(() => instance.resize());
      observer.observe(element);
      const detach = attachTrendInteraction(element, {
        latest: () => latest,
        effective,
        setX,
        setY,
        holdY,
        render,
        reset,
      });
      return () => {
        detach();
        observer.disconnect();
        instance.dispose();
        chart = undefined;
      };
    },
    /** 套用新資料或新高度。 */
    apply(
      series: readonly TrendSeries[],
      panels: readonly Panel[],
      chartHeight: number,
    ) {
      // 結構（圖層、數據項目、參考線與事件的有無、高度）改變時整張重建：
      // 保留時間範圍，各圖層的 Y 軸回到自動。結構沒變只是資料更新（即時資料）時，
      // 保留使用者的縮放與平移，不重置，提示框也不會被中斷。
      const structure = JSON.stringify([
        chartHeight,
        panels.map((panel) => [
          panel.unit,
          panel.series.map((item) => [
            item.id,
            item.form,
            item.colorIndex,
            item.references?.length ?? 0,
            (item.events?.length ?? 0) > 0,
            item.band !== undefined,
            item.fit,
          ]),
        ]),
      ]);
      const rebuild = structure !== built;
      built = structure;
      latest = { ...latest, panels, series };
      const { full } = extentOf(series, latest.timeStep);
      const newestTime = latest.historyNavigation
        ? latestTimeOf(series)
        : undefined;
      if (rebuild) {
        view = { ...view, ys: panels.map(() => undefined) };
      } else if (
        view.x &&
        prevFull &&
        // 間隔改變時最後一點的時間也會變，不是有新資料
        previousStep === latest.timeStep
      ) {
        // 右緣檢視跟隨區間；用最新資料縮放後只跟隨新出現的有效值。
        const shift = view.followLatest
          ? newestTime !== undefined && previousTime !== undefined
            ? newestTime - previousTime
            : 0
          : view.x.max >= prevFull.max - 1
            ? full.max - prevFull.max
            : 0;
        if (shift > 0)
          view = {
            ...view,
            x: {
              min: view.x.min + shift,
              max: view.x.max + shift,
            },
          };
      }
      prevFull = full;
      previousTime = newestTime;
      previousStep = latest.timeStep;
      const { x, ys, timeLabels } = effective();
      chart?.setOption(
        trendOption({
          panels,
          chartHeight,
          x,
          ys,
          timeLabels,
          latest: () => latest,
        }),
        rebuild,
      );
      // 資料換了，自訂狀態以保留的時間範圍為準
      // （手動調整過的 Y 軸也算自訂）
      report();
    },
  };
}
