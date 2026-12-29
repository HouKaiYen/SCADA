/**
 * 圖表的檢視範圍，直接以實際的時間（毫秒）或數值表示，
 * 可以拖到資料範圍之外（留白），像拖動畫布一樣自由移動。
 */
export type Range = { readonly min: number; readonly max: number };

const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high);

export const sameRange = (a: Range, b: Range) =>
  Math.abs(a.min - b.min) < 1e-9 && Math.abs(a.max - b.max) < 1e-9;

/** 時間刻度對齊資料起點，範圍較大時省略整數個資料間隔。 */
export function alignedTimeLabels(range: Range, origin: number, step: number) {
  const stride =
    step * Math.max(1, Math.ceil((range.max - range.min) / step / 8));
  const first = origin + Math.ceil((range.min - origin) / stride) * stride;
  const count = Math.floor((range.max - first) / stride) + 1;
  return Array.from({ length: count }, (_, index) => first + index * stride);
}

/**
 * 以錨點為中心縮放：factor < 1 放大（範圍變小），> 1 縮小。
 * anchor 為 0～1 的相對位置；範圍寬度限制在 minWidth～maxWidth。
 */
export function zoomRange(
  range: Range,
  anchor: number,
  factor: number,
  minWidth: number,
  maxWidth: number,
): Range {
  const width = range.max - range.min;
  const next = clamp(width * factor, minWidth, Math.max(maxWidth, minWidth));
  const ratio = clamp(anchor, 0, 1);
  const min = range.min + width * ratio - next * ratio;
  return { min, max: min + next };
}

/** 平移 delta；有 bounds 時限制在其內（範圍比 bounds 還寬時不限制）。 */
export function panRange(range: Range, delta: number, bounds?: Range): Range {
  const width = range.max - range.min;
  const wanted = range.min + delta;
  const min =
    bounds && bounds.max - bounds.min >= width
      ? clamp(wanted, bounds.min, bounds.max - width)
      : wanted;
  return { min, max: min + width };
}

/** 往上取整成易讀的刻度上限，例如 107.7 → 120。 */
export function niceCeil(value: number): number {
  if (!(value > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(
    (item) => item * power >= value,
  )!;
  return Math.round(step * power * 1e9) / 1e9;
}

/** 自動 Y 範圍：從 0 起，上限依資料取整並留一點邊距。 */
export const autoRange = (values: readonly number[]): Range => ({
  min: 0,
  max: niceCeil(Math.max(0, ...values) * 1.05),
});

/** 貼近資料的 Y 範圍：上下留邊距，端點取整齊數字；資料不跨 0 時範圍也不跨 0。 */
export function fitRange(values: readonly number[]): Range {
  if (values.length === 0) return { min: 0, max: 1 };
  const low = Math.min(...values);
  const high = Math.max(...values);
  const pad =
    high > low ? (high - low) * 0.08 : Math.max(Math.abs(high) * 0.05, 0.5);
  const rough = (high - low + pad * 2) / 5;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((item) => item * power >= rough)! * power;
  const tidy = (value: number) => Math.round(value * 1e9) / 1e9;
  const min = tidy(Math.floor((low - pad) / step) * step);
  const max = tidy(Math.ceil((high + pad) / step) * step);
  return {
    min: low >= 0 ? Math.max(min, 0) : min,
    max: high <= 0 ? Math.min(max, 0) : max,
  };
}

export type Zone = 'plot' | 'xAxis' | 'yAxis' | 'outside';

/** 繪圖區在容器內的固定邊界（像素），與圖表的 grid 設定一致。 */
export const plotMargin = { left: 56, right: 16, top: 20, bottom: 28 } as const;
/** 上下兩個圖層之間的間距 */
export const panelGap = 22;
/** 每個圖層的最小高度 */
export const minPanelHeight = 130;

export type PanelRect = { readonly top: number; readonly height: number };

/** 圖層數量對應的容器最小高度。 */
export const minChartHeight = (count: number) =>
  plotMargin.top +
  plotMargin.bottom +
  count * minPanelHeight +
  Math.max(count - 1, 0) * panelGap;

/** 各圖層在容器內的位置：由上到下等高排列，共用最下方的時間軸。 */
export function panelRects(height: number, count: number): PanelRect[] {
  const inner =
    height -
    plotMargin.top -
    plotMargin.bottom -
    Math.max(count - 1, 0) * panelGap;
  const each = Math.max(inner / Math.max(count, 1), 1);
  return Array.from({ length: count }, (_, index) => ({
    top: plotMargin.top + index * (each + panelGap),
    height: each,
  }));
}

export type Hit = { readonly zone: Zone; readonly panel: number };

/** 滑鼠位置屬於哪一區（繪圖區、Y 軸數字區、X 軸數字區）與哪個圖層。 */
export function hitTest(
  x: number,
  y: number,
  width: number,
  height: number,
  count: number,
): Hit {
  const outside: Hit = { zone: 'outside', panel: 0 };
  if (x < 0 || y < 0 || x > width || y > height) return outside;
  const { left, right, bottom } = plotMargin;
  const rects = panelRects(height, count);
  const panel = rects.findIndex(
    ({ top, height: h }) => y >= top && y <= top + h,
  );
  if (x < left) return panel >= 0 ? { zone: 'yAxis', panel } : outside;
  if (x > width - right) return outside;
  if (panel >= 0) return { zone: 'plot', panel };
  const last = rects.at(-1)!;
  return y > last.top + last.height && y <= height - bottom + bottom
    ? { zone: 'xAxis', panel: rects.length - 1 }
    : outside;
}
