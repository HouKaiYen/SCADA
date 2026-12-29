import {
  autoRange,
  hitTest,
  panRange,
  panelRects,
  plotMargin,
  zoomRange,
  type Range,
} from './axis';
import { extentOf, type Panel } from './trend-data';
import type { TrendSeries } from './trend-types';

/** 互動需要的圖表檢視操作 */
export type TrendViewport = {
  readonly latest: () => {
    readonly panels: readonly Panel[];
    readonly series: readonly TrendSeries[];
    readonly timeStep?: number;
  };
  readonly effective: () => { x: Range; ys: Range[] };
  readonly setX: (next: Range) => void;
  readonly setY: (panel: number, next: Range) => void;
  readonly render: () => void;
  readonly reset: () => void;
};

/** 最少同時顯示的資料點數 */
const minVisible = 5;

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

  // 滾輪：Y 軸區縮放該圖層的 Y，X 軸區與繪圖區縮放時間軸，Ctrl＋滾輪縮放 Y
  const onWheel = (event: WheelEvent) => {
    const { zone, panel, ax, ay } = locate(event);
    if (zone === 'outside') return;
    event.preventDefault();
    const factor = Math.exp(Math.sign(event.deltaY) * 0.18);
    const { x, ys } = view.effective();
    const limit = limits(panel);
    if (zone === 'yAxis' || (zone === 'plot' && event.ctrlKey))
      view.setY(
        panel,
        zoomRange(ys[panel], ay, factor, limit.yMin, limit.yMax),
      );
    else view.setX(zoomRange(x, ax, factor, limit.xMin, limit.xMax));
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
      view.setX(
        panRange(
          drag.x,
          -(dx / drag.width) * (drag.x.max - drag.x.min),
          limit.xBounds,
        ),
      );
      view.setY(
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
      view.setY(
        drag.panel,
        zoomRange(drag.y, 0.5, factor, limit.yMin, limit.yMax),
      );
    } else {
      // 往右拖放大、往左拖縮小
      const limit = limits(0);
      const factor = Math.exp(-(event.clientX - drag.px) / 150);
      view.setX(zoomRange(drag.x, 0.5, factor, limit.xMin, limit.xMax));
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
