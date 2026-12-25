import { useEffect, useMemo, useRef } from 'react';
import {
  autoRange,
  hitTest,
  minChartHeight,
  panRange,
  panelRects,
  plotMargin,
  sameRange,
  zoomRange,
  type Range,
} from './axis';
import { chartTheme, seriesColor } from './chart-theme';
import { echarts } from './echarts-setup';
import './charts.css';

export type TrendPoint = { readonly time: number; readonly value: number };
/** 一筆資料；沒有資料的時間 value 為 null，線條在該處斷開。 */
export type TrendSample = {
  readonly time: number;
  readonly value: number | null;
};

export type TrendSeries = {
  readonly id: string;
  /** 量測名稱，例如「功率」 */
  readonly label: string;
  readonly unit: string;
  readonly digits?: number;
  /** line：連續量；column：區間量（每段用電量） */
  readonly form?: 'line' | 'column';
  /** 固定的色票順序：顏色跟著數據，不隨勾選數量改變 */
  readonly colorIndex: number;
  readonly points: readonly TrendSample[];
  /** 水平參考線，例如契約容量與門檻；Y 軸自動範圍會把它們一併納入 */
  readonly references?: readonly TrendReference[];
  /** 標在曲線上的事件，例如卸載與復歸；滑過該時間點時顯示在提示框 */
  readonly events?: readonly TrendEvent[];
};

export type TrendReference = {
  readonly label: string;
  readonly value: number;
  /** 色票索引；線與文字分開，文字一律用文字色 */
  readonly colorIndex: number;
};

export type TrendEvent = {
  readonly time: number;
  readonly value: number;
  /** 例如「卸載第 2 階段」 */
  readonly label: string;
  /** 補充說明，例如設備群組 */
  readonly detail?: string;
  readonly colorIndex: number;
};

type Props = {
  /** 所有數據共用同一條時間軸；單位不同的數據自動分成上下的圖層，不使用雙 Y 軸 */
  readonly series: readonly TrendSeries[];
  /** 軸與提示框的時間格式 */
  readonly formatTime: (time: number) => string;
  /** 圖表區的建議高度；圖層多時會自動加高 */
  readonly height?: number;
  /** 檢視範圍是否被使用者改過（縮放、平移）；還原為自動時回報 false */
  readonly onCustomChange?: (custom: boolean) => void;
  /** 即時更新狀態：顯示更新時間與暫停鈕；資料更新時保留使用者的縮放與平移 */
  readonly live?: {
    readonly updatedAt: number;
    readonly paused: boolean;
    readonly onTogglePause: () => void;
  };
};

/** 提示框是 HTML 字串，數據名稱與事件說明可能來自使用者輸入，一律跳脫。 */
const escapeHtml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const formatNumber = (value: number | null | undefined, digits: number) =>
  value?.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }) ?? '無資料';

/** 最少同時顯示的資料點數 */
const minVisible = 5;

type Panel = { readonly unit: string; readonly series: readonly TrendSeries[] };

/** 單位相同的數據放同一個圖層。 */
function panelsOf(series: readonly TrendSeries[]): Panel[] {
  const panels: { unit: string; series: TrendSeries[] }[] = [];
  for (const item of series) {
    const found = panels.find(({ unit }) => unit === item.unit);
    if (found) found.series.push(item);
    else panels.push({ unit: item.unit, series: [item] });
  }
  return panels;
}

/** 資料範圍：時間軸全範圍（左右各留半個間隔，長條才不會被切掉）、各圖層的資料。 */
function extentOf(series: readonly TrendSeries[]) {
  const times = series[0]?.points.map(({ time }) => time) ?? [];
  const step = times.length > 1 ? times[1] - times[0] : 1;
  const first = times[0] ?? 0;
  const last = times.at(-1) ?? 0;
  return {
    step,
    full: { min: first - step / 2, max: last + step / 2 } as Range,
  };
}

/** 使用者調整過的範圍；未設定（undefined）代表自動。 */
type View = { x?: Range; ys: (Range | undefined)[] };

type Drag =
  | {
      mode: 'pan';
      px: number;
      py: number;
      x: Range;
      y: Range;
      panel: number;
      width: number;
      height: number;
    }
  | { mode: 'scaleX'; px: number; x: Range }
  | { mode: 'scaleY'; py: number; y: Range; panel: number };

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
  height = 280,
  onCustomChange,
  live,
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<ReturnType<typeof echarts.init> | undefined>(undefined);
  const panels = useMemo(() => panelsOf(series), [series]);
  const chartHeight = Math.max(height, minChartHeight(panels.length));
  const count = series[0]?.points.length ?? 0;

  const view = useRef<View>({ ys: [] });
  const reported = useRef(false);
  // 上一次建構圖表的結構與資料範圍：結構沒變時只更新資料，保留使用者的檢視範圍
  const built = useRef('');
  const prevFull = useRef<Range | undefined>(undefined);
  // 事件處理與格式函式讀取最新值，不因函式換新而重建圖表
  const latest = useRef({ formatTime, onCustomChange, panels, series });
  useEffect(() => {
    latest.current = { formatTime, onCustomChange, panels, series };
  });

  /** 目前實際顯示的範圍：使用者調整過的用調整值，否則自動。 */
  const effective = () => {
    const { panels: current, series: all } = latest.current;
    const { full } = extentOf(all);
    const x = view.current.x ?? full;
    const ys = current.map((panel, index) => {
      const manual = view.current.ys[index];
      if (manual) return manual;
      const visible = panel.series.flatMap((item) => [
        ...item.points
          .filter(({ time }) => time >= x.min && time <= x.max)
          .map(({ value }) => value ?? 0),
        ...(item.references ?? []).map(({ value }) => value),
      ]);
      return autoRange(visible);
    });
    return { x, ys, full };
  };

  /** 把範圍同步到圖表，並回報是否為自訂。 */
  const render = () => {
    const { x, ys } = effective();
    chart.current?.setOption({
      xAxis: ys.map(() => ({ min: x.min, max: x.max })),
      yAxis: ys.map((y) => ({ min: y.min, max: y.max })),
    });
    const custom =
      view.current.x !== undefined || view.current.ys.some(Boolean);
    if (custom !== reported.current) {
      reported.current = custom;
      latest.current.onCustomChange?.(custom);
    }
  };
  const renderRef = useRef(render);
  useEffect(() => {
    renderRef.current = render;
  });

  const resetAll = () => {
    view.current = { ys: latest.current.panels.map(() => undefined) };
    renderRef.current();
  };

  /** 更新時間軸範圍；回到全範圍時視為自動。 */
  const setX = (next: Range) => {
    const { full } = extentOf(latest.current.series);
    view.current = {
      ...view.current,
      x: sameRange(next, full) ? undefined : next,
    };
  };
  const setY = (panel: number, next: Range) => {
    const ys = [...view.current.ys];
    ys[panel] = next;
    view.current = { ...view.current, ys };
  };

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const instance = echarts.init(element);
    chart.current = instance;
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(element);

    const locate = (event: MouseEvent) => {
      const rect = element.getBoundingClientRect();
      const { left, right, top, bottom } = plotMargin;
      const panelCount = latest.current.panels.length;
      const rects = panelRects(rect.height, panelCount);
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const hit = hitTest(x, y, rect.width, rect.height, panelCount);
      const panelRect = rects[hit.panel] ?? rects[0];
      const width = Math.max(rect.width - left - right, 1);
      return {
        ...hit,
        width,
        height: Math.max(panelRect?.height ?? rect.height - top - bottom, 1),
        // 0～1：X 由左到右、Y 由下到上（該圖層內）
        ax: Math.min(Math.max((x - left) / width, 0), 1),
        ay: panelRect
          ? Math.min(Math.max(1 - (y - panelRect.top) / panelRect.height, 0), 1)
          : 0.5,
      };
    };

    /** 各種縮放與平移的限制：最少 minVisible 筆、最多放大到全範圍的 3 倍，可拖出資料一倍寬的留白。 */
    const limits = (panel: number) => {
      const { step, full } = extentOf(latest.current.series);
      const width = full.max - full.min;
      const auto = autoRange(
        latest.current.panels[panel]?.series.flatMap((item) => [
          ...item.points.map(({ value }) => value ?? 0),
          ...(item.references ?? []).map(({ value }) => value),
        ]) ?? [],
      );
      return {
        xMin: step * (minVisible - 1),
        xMax: width * 3,
        xBounds: { min: full.min - width, max: full.max + width },
        yMin: auto.max / 200,
        yMax: auto.max * 4,
        yBounds: { min: -auto.max, max: auto.max * 4 },
      };
    };

    // 滾輪：Y 軸區縮放該圖層的 Y，X 軸區與繪圖區縮放時間軸，Ctrl＋滾輪縮放 Y
    const onWheel = (event: WheelEvent) => {
      const { zone, panel, ax, ay } = locate(event);
      if (zone === 'outside') return;
      event.preventDefault();
      const factor = Math.exp(Math.sign(event.deltaY) * 0.18);
      const { x, ys } = effective();
      const limit = limits(panel);
      if (zone === 'yAxis' || (zone === 'plot' && event.ctrlKey))
        setY(panel, zoomRange(ys[panel], ay, factor, limit.yMin, limit.yMax));
      else setX(zoomRange(x, ax, factor, limit.xMin, limit.xMax));
      renderRef.current();
    };

    let drag: Drag | undefined;

    const cursorFor = (event: MouseEvent) => {
      const { zone } = locate(event);
      element.style.cursor =
        zone === 'yAxis'
          ? 'ns-resize'
          : zone === 'xAxis'
            ? 'ew-resize'
            : zone === 'plot'
              ? 'grab'
              : 'default';
    };

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const { zone, panel, width, height: panelHeight } = locate(event);
      if (zone === 'outside') return;
      const { x, ys } = effective();
      drag =
        zone === 'yAxis'
          ? { mode: 'scaleY', py: event.clientY, y: ys[panel], panel }
          : zone === 'xAxis'
            ? { mode: 'scaleX', px: event.clientX, x }
            : {
                mode: 'pan',
                px: event.clientX,
                py: event.clientY,
                x,
                y: ys[panel],
                panel,
                width,
                height: panelHeight,
              };
      element.setPointerCapture(event.pointerId);
      if (zone === 'plot') element.style.cursor = 'grabbing';
    };

    const onMove = (event: PointerEvent) => {
      if (!drag) {
        cursorFor(event);
        return;
      }
      if (drag.mode === 'pan') {
        const limit = limits(drag.panel);
        const dx = event.clientX - drag.px;
        const dy = event.clientY - drag.py;
        // 圖表跟著滑鼠走：往右拖看到更早的資料、往下拖看到更高的數值範圍
        setX(
          panRange(
            drag.x,
            -(dx / drag.width) * (drag.x.max - drag.x.min),
            limit.xBounds,
          ),
        );
        setY(
          drag.panel,
          panRange(
            drag.y,
            (dy / drag.height) * (drag.y.max - drag.y.min),
            limit.yBounds,
          ),
        );
      } else if (drag.mode === 'scaleY') {
        // 往上拖放大、往下拖縮小
        const limit = limits(drag.panel);
        const factor = Math.exp((event.clientY - drag.py) / 150);
        setY(
          drag.panel,
          zoomRange(drag.y, 0.5, factor, limit.yMin, limit.yMax),
        );
      } else {
        // 往右拖放大、往左拖縮小
        const limit = limits(0);
        const factor = Math.exp(-(event.clientX - drag.px) / 150);
        setX(zoomRange(drag.x, 0.5, factor, limit.xMin, limit.xMax));
      }
      renderRef.current();
    };

    const onUp = (event: PointerEvent) => {
      drag = undefined;
      if (element.hasPointerCapture(event.pointerId))
        element.releasePointerCapture(event.pointerId);
      cursorFor(event);
    };
    const onDouble = (event: MouseEvent) => {
      if (locate(event).zone !== 'outside') resetAll();
    };

    element.addEventListener('wheel', onWheel, { passive: false });
    element.addEventListener('pointerdown', onDown);
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', onUp);
    element.addEventListener('pointercancel', onUp);
    element.addEventListener('dblclick', onDouble);
    return () => {
      element.removeEventListener('wheel', onWheel);
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
      element.removeEventListener('dblclick', onDouble);
      observer.disconnect();
      instance.dispose();
      chart.current = undefined;
    };
    // 事件處理器只讀 ref，掛載一次即可
  }, []);

  useEffect(() => {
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
        ]),
      ]),
    ]);
    const rebuild = structure !== built.current;
    built.current = structure;
    latest.current = { ...latest.current, panels, series };
    const { full } = extentOf(series);
    if (rebuild) {
      view.current = { x: view.current.x, ys: panels.map(() => undefined) };
    } else if (
      view.current.x &&
      prevFull.current &&
      view.current.x.max >= prevFull.current.max - 1
    ) {
      // 正看著最新資料的右緣：新資料進來時跟著往前移，維持同樣的視窗寬度
      const shift = full.max - prevFull.current.max;
      if (shift > 0)
        view.current = {
          ...view.current,
          x: {
            min: view.current.x.min + shift,
            max: view.current.x.max + shift,
          },
        };
    }
    prevFull.current = full;
    const { x, ys } = effective();
    const rects = panelRects(chartHeight, panels.length);
    const lastPanel = panels.length - 1;
    const metas = panels.flatMap((panel, panelIndex) =>
      panel.series.map((item) => ({ item, panelIndex, panel })),
    );

    chart.current?.setOption(
      {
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
            const current = latest.current.series;
            const rows = current
              .map((item) => {
                const value = item.points.find(
                  (point) => point.time === time,
                )?.value;
                if (value === undefined) return '';
                return `<div><span class="chart-tooltip__key" style="background:${seriesColor(item.colorIndex)}"></span><strong>${formatNumber(value, item.digits ?? 1)} ${value === null ? '' : escapeHtml(item.unit)}</strong><span>${escapeHtml(item.label)}</span></div>`;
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
            return `<div class="chart-tooltip"><small>${latest.current.formatTime(time)}</small>${rows}${events}</div>`;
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
            formatter: (value: number) => latest.current.formatTime(value),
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
        series: metas.map(({ item, panelIndex, panel }) => {
          const color = seriesColor(item.colorIndex);
          const data = item.points.map(({ time, value }) => [time, value]);
          const base = {
            name: item.label,
            xAxisIndex: panelIndex,
            yAxisIndex: panelIndex,
            data,
          };
          return item.form === 'column'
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
                // 有斷開處時標出每一點，單獨一筆的資料才看得到
                showSymbol: item.points.some(({ value }) => value === null),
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
                ...(panel.series.length === 1
                  ? { areaStyle: { color, opacity: chartTheme.areaOpacity } }
                  : {}),
              };
        }),
      },
      rebuild,
    );
    // 資料換了，自訂狀態以保留的時間範圍為準
    // （手動調整過的 Y 軸也算自訂）
    const custom =
      view.current.x !== undefined || view.current.ys.some(Boolean);
    if (custom !== reported.current) {
      reported.current = custom;
      latest.current.onCustomChange?.(custom);
    }
  }, [series, panels, chartHeight]);

  return (
    <figure className="chart">
      <div className="chart__axes">
        {series.length > 1 && (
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
        )}
        {live && (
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
        )}
        <button type="button" onClick={resetAll}>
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
        拖曳移動圖表 · 滾輪縮放 · 在 X／Y 軸數字區滾輪或拖曳可縮放該軸 ·
        雙擊或按「自動」還原
      </p>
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
    </figure>
  );
}
