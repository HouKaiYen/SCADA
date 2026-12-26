import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Box } from '../model/lighting';
import { dragThreshold, type Client } from './use-light-transform';

type Marquee = {
  readonly from: Client;
  /** 圖面座標的框；尚未拖曳時為空值 */
  readonly box?: Box;
  /** 放開時沒有拖曳，視為點選 */
  readonly onClick: () => void;
  readonly onFinish: (box: Box) => void;
};

/** 在圖面上拖曳框選；Esc 取消。 */
export function useLightMarquee(svg: RefObject<SVGSVGElement | null>) {
  const [marquee, setMarquee] = useState<Marquee>();
  // 移動後立刻放開時畫面可能還沒重繪，放開以此為準
  const latest = useRef<Marquee>(undefined);

  function update(next: Marquee | undefined) {
    latest.current = next;
    setMarquee(next);
  }

  /** 畫面像素換成圖面座標 */
  function boxOf(from: Client, to: Client): Box | undefined {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return undefined;
    const x = [from.clientX, to.clientX].map(
      (at) => (at - matrix.e) / matrix.a,
    );
    const y = [from.clientY, to.clientY].map(
      (at) => (at - matrix.f) / matrix.d,
    );
    return {
      left: Math.min(...x),
      right: Math.max(...x),
      top: Math.min(...y),
      bottom: Math.max(...y),
    };
  }

  function close() {
    update(undefined);
  }

  // 每次繪製後重新註冊，讓監聽使用最新的狀態
  useEffect(() => {
    if (!marquee) return;
    function move(event: PointerEvent) {
      if (!latest.current) return;
      const { from, box } = latest.current;
      const distance = Math.hypot(
        event.clientX - from.clientX,
        event.clientY - from.clientY,
      );
      if (box || distance >= dragThreshold)
        update({ ...latest.current, box: boxOf(from, event) });
    }
    function up() {
      const ended = latest.current;
      close();
      if (ended?.box) ended.onFinish(ended.box);
      else ended?.onClick();
    }
    function key(event: KeyboardEvent) {
      if (event.code === 'Escape') close();
      event.preventDefault();
      event.stopPropagation();
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', close);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', close);
      window.removeEventListener('keydown', key, true);
    };
  });

  function startMarquee(
    { clientX, clientY }: Client,
    handlers: Pick<Marquee, 'onClick' | 'onFinish'>,
  ) {
    update({ from: { clientX, clientY }, ...handlers });
  }

  return { box: marquee?.box, startMarquee };
}
