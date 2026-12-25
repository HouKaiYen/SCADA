import { useRef, useState, type PointerEvent } from 'react';

/** 拖曳卡片到另一張卡片上即移到該位置。 */
export function useCardDrag(
  ids: readonly string[],
  move: (id: string, index: number) => void,
) {
  const pointer = useRef<number | undefined>(undefined);
  const [drag, setDrag] = useState<{ id: string; over?: string }>();

  function start(event: PointerEvent<HTMLLIElement>, id: string) {
    const target = event.target as Element;
    // 觸控只能從把手拖曳，卡片其他位置保留給捲動
    if (
      event.button !== 0 ||
      target.closest('a, button, summary, input, label') ||
      (event.pointerType !== 'mouse' && !target.closest('.energy-card__handle'))
    )
      return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = event.pointerId;
    setDrag({ id });
  }

  function over(event: PointerEvent) {
    if (pointer.current !== event.pointerId || !drag) return;
    const card = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-card]');
    const next = card?.dataset.card;
    const target = next === drag.id ? undefined : next;
    if (target !== drag.over) setDrag({ id: drag.id, over: target });
  }

  function finish(drop: boolean) {
    if (drop && drag?.over) move(drag.id, ids.indexOf(drag.over));
    pointer.current = undefined;
    setDrag(undefined);
  }

  return { drag, start, over, finish };
}
