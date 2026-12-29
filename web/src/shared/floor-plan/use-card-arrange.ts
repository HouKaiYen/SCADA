import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  dropSide,
  isTile,
  placePoint,
  stepPoint,
  type DropSide,
} from './card-layout';
import type { FloorPoint } from './types';

/** 移動未超過此距離視為點選 */
const dragThreshold = 4;

type Target = { readonly id: string; readonly side: DropSide };

/** 拖曳或以方向鍵調整卡片上點位區塊的位置；未提供 onArrange 時不啟用。 */
export function useCardArrange(
  rows: readonly (readonly FloorPoint[])[],
  onArrange?: (rows: string[][]) => void,
) {
  const [drag, setDrag] = useState<{ id: string; target?: Target }>();
  if (!onArrange) return () => ({});

  const ids = rows.map((row) => row.map(({ id }) => id));
  const tiles = new Set(
    rows.flatMap((row) => row.filter(isTile).map(({ id }) => id)),
  );

  function start(event: PointerEvent<HTMLElement>, id: string) {
    if (event.button !== 0) return;
    const { clientX, clientY } = event;
    const card = event.currentTarget.closest('[data-arrange-card]');
    const listeners = new AbortController();
    const { signal } = listeners;
    let moved = false;
    let target: Target | undefined;
    const finish = () => {
      listeners.abort();
      setDrag(undefined);
    };
    window.addEventListener(
      'pointermove',
      (move) => {
        moved ||=
          Math.hypot(move.clientX - clientX, move.clientY - clientY) >=
          dragThreshold;
        if (!moved) return;
        const under = document.elementFromPoint(move.clientX, move.clientY);
        if (!under || !card?.contains(under)) target = undefined;
        const block = under?.closest<HTMLElement>('[data-point-id]');
        const over = block?.dataset.pointId;
        // 在區塊之間的空隙時沿用上一個位置
        if (block && over && card?.contains(block)) {
          const box = block.getBoundingClientRect();
          target =
            over === id
              ? undefined
              : {
                  id: over,
                  side: dropSide(
                    (move.clientX - box.left) / box.width,
                    (move.clientY - box.top) / box.height,
                    tiles.has(id) && tiles.has(over),
                  ),
                };
        }
        setDrag({ id, target });
      },
      { signal },
    );
    window.addEventListener(
      'pointerup',
      () => {
        finish();
        if (target) onArrange?.(placePoint(ids, id, target.id, target.side));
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

  return (point: FloorPoint) => ({
    'data-point-id': point.id,
    'data-dragged': drag?.id === point.id || undefined,
    'data-drop': drag?.target?.id === point.id ? drag.target.side : undefined,
    tabIndex: 0,
    'aria-description': '拖曳或按方向鍵調整位置',
    onPointerDown: (event: PointerEvent<HTMLElement>) => start(event, point.id),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (!event.key.startsWith('Arrow')) return;
      event.preventDefault();
      const card = event.currentTarget.closest('[data-arrange-card]');
      onArrange(stepPoint(ids, point.id, event.key, (id) => tiles.has(id)));
      // 換到另一列時元素會重建，移動後把焦點放回同一區塊
      requestAnimationFrame(() =>
        card
          ?.querySelector<HTMLElement>(
            `[data-point-id="${CSS.escape(point.id)}"]`,
          )
          ?.focus(),
      );
    },
  });
}
