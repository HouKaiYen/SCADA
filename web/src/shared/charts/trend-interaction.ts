import {
  autoRange,
  hitTest,
  panRange,
  panelRects,
  plotMargin,
  zoomRange,
  type Range,
} from './axis';
import { extentOf, latestTimeOf, type Panel } from './trend-data';
import type { TrendSeries } from './trend-types';

/** 互動需要的圖表檢視操作 */
export type TrendViewport = {
  readonly latest: () => {
    readonly panels: readonly Panel[];
    readonly series: readonly TrendSeries[];
    readonly timeStep?: number;
    readonly historyNavigation?: boolean;
  };
  readonly effective: () => { x: Range; ys: Range[] };
  readonly setX: (next: Range, followLatest?: boolean) => void;
  readonly setY: (panel: number, next: Range) => void;
  readonly render: () => void;
  readonly reset: () => void;
};

/** 最少同時顯示的資料點數 */
const minVisible = 5;

type ZoomTarget = { range: Range; anchor: number };

/** 可見的錨點維持原位；不在畫面時將它帶回指定的相對位置。 */
function zoomTarget(
  range: Range,
  value: number,
  offscreenAnchor: number,
): ZoomTarget {
  const width = range.max - range.min;
  if (value >= range.min && value <= range.max) {
    return { range, anchor: (value - range.min) / width };
  }
  const min = value - width * offscreenAnchor;
  return { range: { min, max: min + width }, anchor: offscreenAnchor };
}

type Drag =
  | {
      mode: 'pan';
      px: number;
      py: number;
      x: Range;
      ys: Range[];
      panel: number;
      width: number;
      height: number;
      axis?: 'x' | 'y';
    }
  | { mode: 'scaleX'; px: number; target: ZoomTarget; ys: Range[] }
  | { mode: 'scaleY'; py: number; target: ZoomTarget; panel: number };

/** 在圖表元素上掛拖曳、滾輪與雙擊；回傳解除函式。 */
export function attachTrendInteraction(
  element: HTMLDivElement,
  view: TrendViewport,
) {
  const locate = (event: MouseEvent) => {
    const rect = element.getBoundingClientRect();
    const { left, right, top, bottom } = plotMargin;
    const panelCount = view.latest().panels.length;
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
    const { series, timeStep, panels } = view.latest();
    const { step, full } = extentOf(series, timeStep);
    const width = full.max - full.min;
    const auto = autoRange(
      panels[panel]?.series.flatMap((item) => [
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

  const newestX = (x: Range) =>
    zoomTarget(x, latestTimeOf(view.latest().series) ?? x.max, 1);

  const medianY = (panel: number, x: Range, y: Range) => {
    const values = view
      .latest()
      .panels[panel].series.flatMap(({ points }) =>
        points
          .filter(({ time }) => time >= x.min && time <= x.max)
          .map(({ value }) => value),
      )
      .filter((value): value is number => value !== null)
      .sort((a, b) => a - b);
    if (values.length === 0) return { range: y, anchor: 0.5 };
    const middle = (values.length - 1) / 2;
    const median =
      values[Math.floor(middle)] / 2 + values[Math.ceil(middle)] / 2;
    return zoomTarget(y, median, 0.5);
  };

  // 滾輪：Y 軸區縮放該圖層的 Y，X 軸區與繪圖區縮放時間軸，Ctrl＋滾輪縮放 Y
  const onWheel = (event: WheelEvent) => {
    const { zone, panel, ax, ay } = locate(event);
    if (zone === 'outside') return;
    event.preventDefault();
    const factor = Math.exp(Math.sign(event.deltaY) * 0.18);
    const { x, ys } = view.effective();
    const limit = limits(panel);
    const historyNavigation = view.latest().historyNavigation;
    if (zone === 'yAxis' || (zone === 'plot' && event.ctrlKey)) {
      const { range, anchor } =
        zone === 'yAxis' && historyNavigation
          ? medianY(panel, x, ys[panel])
          : { range: ys[panel], anchor: ay };
      view.setY(
        panel,
        zoomRange(range, anchor, factor, limit.yMin, limit.yMax),
      );
    } else {
      const followLatest = zone === 'xAxis' && historyNavigation;
      const { range, anchor } = followLatest
        ? newestX(x)
        : { range: x, anchor: ax };
      view.setX(
        zoomRange(range, anchor, factor, limit.xMin, limit.xMax),
        followLatest,
      );
      if (followLatest) ys.forEach((y, index) => view.setY(index, y));
    }
    view.render();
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
    const { x, ys } = view.effective();
    const historyNavigation = view.latest().historyNavigation;
    drag =
      zone === 'yAxis'
        ? {
            mode: 'scaleY',
            py: event.clientY,
            target: historyNavigation
              ? medianY(panel, x, ys[panel])
              : { range: ys[panel], anchor: 0.5 },
            panel,
          }
        : zone === 'xAxis'
          ? {
              mode: 'scaleX',
              px: event.clientX,
              target: historyNavigation
                ? newestX(x)
                : { range: x, anchor: 0.5 },
              ys,
            }
          : {
              mode: 'pan',
              px: event.clientX,
              py: event.clientY,
              x,
              ys,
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
      const dx = event.clientX - drag.px;
      const dy = event.clientY - drag.py;
      if (view.latest().historyNavigation && drag.axis === undefined) {
        const horizontal = Math.abs(dx);
        const vertical = Math.abs(dy);
        if (Math.max(horizontal, vertical) < 4) return;
        drag.axis = horizontal >= vertical ? 'x' : 'y';
        if (drag.axis === 'x')
          drag.ys.forEach((y, index) => view.setY(index, y));
      }

      const limit = limits(drag.panel);
      // 圖表跟著滑鼠走：往右拖看到更早的資料、往下拖看到更高的數值範圍
      if (drag.axis !== 'y') {
        view.setX(
          panRange(
            drag.x,
            -(dx / drag.width) * (drag.x.max - drag.x.min),
            limit.xBounds,
          ),
        );
      }
      if (drag.axis !== 'x') {
        const y = drag.ys[drag.panel];
        view.setY(
          drag.panel,
          panRange(y, (dy / drag.height) * (y.max - y.min), limit.yBounds),
        );
      }
    } else if (drag.mode === 'scaleY') {
      // 往上拖放大、往下拖縮小
      const limit = limits(drag.panel);
      const factor = Math.exp((event.clientY - drag.py) / 150);
      const { range, anchor } = drag.target;
      view.setY(
        drag.panel,
        zoomRange(range, anchor, factor, limit.yMin, limit.yMax),
      );
    } else {
      // 往右拖放大、往左拖縮小
      const limit = limits(0);
      const factor = Math.exp(-(event.clientX - drag.px) / 150);
      const { range, anchor } = drag.target;
      const followLatest = view.latest().historyNavigation;
      view.setX(
        zoomRange(range, anchor, factor, limit.xMin, limit.xMax),
        followLatest,
      );
      if (followLatest) drag.ys.forEach((y, index) => view.setY(index, y));
    }
    view.render();
  };

  const onUp = (event: PointerEvent) => {
    drag = undefined;
    if (element.hasPointerCapture(event.pointerId))
      element.releasePointerCapture(event.pointerId);
    cursorFor(event);
  };
  const onDouble = (event: MouseEvent) => {
    if (locate(event).zone !== 'outside') view.reset();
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
  };
}
