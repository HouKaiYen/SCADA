import { useState, type PointerEvent } from 'react';
import { moveTo } from '@/shared/lib';

/** 子系統列的順序：拖曳把手或逐步移動。 */
export function useRowDrag(
  ids: string[],
  onOrderChange: (ids: string[]) => void,
) {
  const [rowDrag, setRowDrag] = useState<{ id: string; over: number }>();

  function moveRow(id: string, to: number) {
    if (to >= 0 && to < ids.length && ids.indexOf(id) !== to)
      onOrderChange(moveTo(ids, id, to));
  }

  /** 由把手拖曳整列，放開時移到所在列的位置。 */
  function startRowDrag(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (event.button !== 0) return;
    const table = event.currentTarget.closest('table');
    const listeners = new AbortController();
    const { signal } = listeners;
    let over = ids.indexOf(id);
    const finish = () => {
      listeners.abort();
      setRowDrag(undefined);
    };
    setRowDrag({ id, over });
    window.addEventListener(
      'pointermove',
      (move) => {
        const row = document
          .elementFromPoint(move.clientX, move.clientY)
          ?.closest<HTMLElement>('tr[data-row]');
        if (!row || !table?.contains(row)) return;
        over = Number(row.dataset.row);
        setRowDrag({ id, over });
      },
      { signal },
    );
    window.addEventListener(
      'pointerup',
      () => {
        finish();
        moveRow(id, over);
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

  return { rowDrag, moveRow, startRowDrag };
}
