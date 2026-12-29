import { useState, type PointerEvent } from 'react';

export type Cell = { readonly row: number; readonly column: number };
/** 拖曳塗選的範圍；起點原本未選則整框選取，已選則整框取消。 */
type Paint = { from: Cell; to: Cell; selected: boolean };

export const between = (value: number, a: number, b: number) =>
  value >= Math.min(a, b) && value <= Math.max(a, b);

export const inPaint = ({ from, to }: Paint, row: number, column: number) =>
  between(row, from.row, to.row) && between(column, from.column, to.column);

function cellAt(table: Element | null, x: number, y: number): Cell | undefined {
  const cell = document
    .elementFromPoint(x, y)
    ?.closest<HTMLElement>('td[data-column]');
  if (!cell || !table?.contains(cell)) return undefined;
  return { row: Number(cell.dataset.row), column: Number(cell.dataset.column) };
}

/** 滑鼠拖曳塗選儲存格；放開時回報起訖格與要套用的勾選狀態。 */
export function useCellPaint(
  onPaint: (from: Cell, to: Cell, selected: boolean) => void,
) {
  const [paint, setPaint] = useState<Paint>();

  /** 只處理滑鼠跨格拖曳；單格點選、觸控與鍵盤由原生 checkbox 處理。 */
  function startPaint(
    event: PointerEvent<HTMLTableCellElement>,
    from: Cell,
    selected: boolean,
  ) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const table = event.currentTarget.closest('table');
    const listeners = new AbortController();
    const { signal } = listeners;
    let current: Paint = { from, to: from, selected };
    const finish = () => {
      listeners.abort();
      setPaint(undefined);
    };
    window.addEventListener(
      'pointermove',
      (move) => {
        const to = cellAt(table, move.clientX, move.clientY);
        if (!to) return;
        if (to.row === current.to.row && to.column === current.to.column)
          return;
        current = { ...current, to };
        setPaint(current);
      },
      { signal },
    );
    window.addEventListener(
      'pointerup',
      () => {
        finish();
        const { to } = current;
        if (to.row === from.row && to.column === from.column) return;
        onPaint(from, to, selected);
      },
      { signal },
    );
    window.addEventListener('pointercancel', finish, { signal });
    window.addEventListener(
      'keydown',
      (key) => {
        if (key.key === 'Escape') finish();
      },
      { signal },
    );
  }

  return { paint, startPaint };
}
