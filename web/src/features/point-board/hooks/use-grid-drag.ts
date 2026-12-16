import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { clamp } from '../model/board-grid';
import type { GridRect } from '../model/point-board';

type Metrics = {
  readonly columns: number;
  readonly row: number;
  readonly gap: number;
};

type Drag = {
  readonly key: string;
  readonly mode: 'move' | 'resize';
  readonly pointerX: number;
  readonly pointerY: number;
  readonly origin: GridRect;
  /** 按下的格子相對於左上角的欄列 */
  readonly grabX: number;
  readonly grabY: number;
  /** 按下時量到的欄寬（含間距），預覽框以像素定位 */
  readonly columnPitch: number;
  readonly target?: GridRect;
  /** 被拖曳的元素，用來量測最小大小 */
  readonly element: HTMLElement;
};

const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * 在 CSS Grid 上拖曳移動、拉 `.grid-resize` 調整大小、方向鍵微調（Shift 調整大小）。
 * 拖曳的元素需在格線內並標示 `data-grid-item`；自動排入的項目由畫面量測目前位置。
 */
export function useGridDrag({
  columns,
  row,
  gap,
  canPlace,
  onPlace,
  onClick,
  fit = (rect) => clamp(rect, columns),
  minSpan,
}: Metrics & {
  /** 調整大小時的下限（例如文字不截斷、卡片不需捲動），w 為目標欄數 */
  minSpan?: (
    key: string,
    element: HTMLElement,
    w: number,
  ) => { w: number; h: number };
  /** 預覽與放置一致的收合方式；預設超出右邊時往左推 */
  fit?: (rect: GridRect) => GridRect;
  /** 預覽是否可以放置 */
  canPlace: (key: string, rect: GridRect) => boolean;
  onPlace: (key: string, rect: GridRect) => void;
  /** 按下後沒有移動，視為點選 */
  onClick: (key: string) => void;
}) {
  const grid = useRef<HTMLUListElement & HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag>();

  function pitch(element: HTMLElement) {
    const box = element.getBoundingClientRect();
    return { box, column: (box.width + gap) / columns, row: row + gap };
  }

  function measure(gridElement: HTMLElement, element: Element): GridRect {
    const { box, column, row: rowPitch } = pitch(gridElement);
    const rect = element.getBoundingClientRect();
    return {
      x: Math.round((rect.left - box.left) / column) + 1,
      y: Math.round((rect.top - box.top) / rowPitch) + 1,
      w: Math.max(1, Math.round((rect.width + gap) / column)),
      h: Math.max(1, Math.round((rect.height + gap) / rowPitch)),
    };
  }

  function cellAt(gridElement: HTMLElement, x: number, y: number) {
    const { box, column, row: rowPitch } = pitch(gridElement);
    return {
      x: Math.floor((x - box.left) / column) + 1,
      y: Math.floor((y - box.top) / rowPitch) + 1,
    };
  }

  const itemOf = (element: HTMLElement): HTMLElement =>
    element.closest<HTMLElement>('[data-grid-item]') ?? element;

  /** 縮小時不小於內容需要的大小：先定寬度，再依寬度決定高度下限 */
  function bounded(key: string, element: HTMLElement, rect: GridRect) {
    if (!minSpan) return rect;
    const w = Math.max(rect.w, minSpan(key, element, rect.w).w);
    return { ...rect, w, h: Math.max(rect.h, minSpan(key, element, w).h) };
  }

  function start(event: PointerEvent<HTMLElement>, key: string) {
    const gridElement = grid.current;
    if (event.button !== 0 || !gridElement) return;
    const element = itemOf(event.currentTarget);
    const origin = measure(gridElement, element);
    const cell = cellAt(gridElement, event.clientX, event.clientY);
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({
      key,
      element,
      mode:
        event.target instanceof Element && event.target.closest('.grid-resize')
          ? 'resize'
          : 'move',
      pointerX: event.clientX,
      pointerY: event.clientY,
      origin,
      grabX: cell.x - origin.x,
      grabY: cell.y - origin.y,
      columnPitch: pitch(gridElement).column,
    });
  }

  function move(event: PointerEvent<HTMLElement>) {
    const gridElement = grid.current;
    if (!drag || !gridElement) return;
    const moved =
      drag.target ||
      Math.hypot(event.clientX - drag.pointerX, event.clientY - drag.pointerY) >
        4;
    if (!moved) return;
    const cell = cellAt(gridElement, event.clientX, event.clientY);
    const { origin } = drag;
    setDrag({
      ...drag,
      target:
        drag.mode === 'move'
          ? { ...origin, x: cell.x - drag.grabX, y: cell.y - drag.grabY }
          : bounded(drag.key, drag.element, {
              ...origin,
              w: Math.max(1, cell.x - origin.x + 1),
              h: Math.max(1, cell.y - origin.y + 1),
            }),
    });
  }

  function end() {
    if (!drag) return;
    if (drag.target) onPlace(drag.key, drag.target);
    else onClick(drag.key);
    setDrag(undefined);
  }

  /** 方向鍵移動，Shift 加方向鍵調整大小；current 為已放置的位置 */
  function nudge(
    event: KeyboardEvent<HTMLElement>,
    key: string,
    current?: GridRect,
  ) {
    const step = arrows[event.key];
    const gridElement = grid.current;
    if (!step || !gridElement) return false;
    event.preventDefault();
    const element = itemOf(event.currentTarget);
    const rect = current ?? measure(gridElement, element);
    const [dx, dy] = step;
    onPlace(
      key,
      event.shiftKey
        ? bounded(key, element, { ...rect, w: rect.w + dx, h: rect.h + dy })
        : { ...rect, x: rect.x + dx, y: rect.y + dy },
    );
    return true;
  }

  // 預覽框以像素定位：下方預留的空白不是格線列，用列號會撐滿整個高度
  const target = drag?.target && fit(drag.target);
  const preview = drag &&
    target && {
      valid: canPlace(drag.key, target),
      style: {
        left: (target.x - 1) * drag.columnPitch,
        top: (target.y - 1) * (row + gap),
        width: target.w * drag.columnPitch - gap,
        height: target.h * (row + gap) - gap,
      } satisfies CSSProperties,
    };

  return {
    grid,
    preview,
    isDragging: (key: string) => drag?.key === key,
    /** 綁在可拖曳的元素（格子本身或分區標題列）上 */
    handlers: (key: string) => ({
      onPointerDown: (event: PointerEvent<HTMLElement>) => start(event, key),
      onPointerMove: move,
      onPointerUp: end,
      onPointerCancel: () => setDrag(undefined),
    }),
    nudge,
  };
}
