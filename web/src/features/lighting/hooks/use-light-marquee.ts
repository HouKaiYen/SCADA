import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Box } from '../model/box-touch';
import type { SelectHow } from '../model/light-selection';
import {
  dragThreshold,
  planPosition,
  type Client,
} from './use-light-transform';

type Marquee = {
  readonly from: Client;
  readonly how: SelectHow;
  /** 圖面座標的框；尚未拖曳時為空值 */
  readonly box?: Box;
  /** 放開時沒有拖曳，視為點選 */
  readonly onClick?: () => void;
};

const howOf = (event: { ctrlKey: boolean; shiftKey: boolean }): SelectHow =>
  event.ctrlKey ? 'subtract' : event.shiftKey ? 'add' : 'set';

/** 拖曳框選：Shift 加選、Ctrl 減選，Esc 或右鍵取消；按 B 後可從任何位置開始。 */
export function useLightMarquee(
  svg: RefObject<SVGSVGElement | null>,
  onFinish: (box: Box, how: SelectHow) => void,
) {
  const [marquee, setMarquee] = useState<Marquee>();
  const [armed, setArmed] = useState(false);
  // 移動後立刻放開時畫面可能還沒重繪，放開以此為準
  const latest = useRef<Marquee>(undefined);

  function update(next: Marquee | undefined) {
    latest.current = next;
    setMarquee(next);
  }

  function boxOf(from: Client, to: Client): Box {
    const [a, b] = [from, to].map((at) => planPosition(svg.current, at));
    return {
      left: Math.min(a.x, b.x),
      right: Math.max(a.x, b.x),
      top: Math.min(a.y, b.y),
      bottom: Math.max(a.y, b.y),
    };
  }

  function close() {
    update(undefined);
    setArmed(false);
  }

  function startMarquee(
    event: Client & { ctrlKey: boolean; shiftKey: boolean },
    onClick?: () => void,
  ) {
    const { clientX, clientY } = event;
    update({ from: { clientX, clientY }, how: howOf(event), onClick });
  }

  // 每次繪製後重新註冊，讓監聽使用最新的狀態
  useEffect(() => {
    if (!marquee && !armed) return;
    function down(event: PointerEvent) {
      const onPlan =
        event.target instanceof Node && svg.current?.contains(event.target);
      if (event.button === 0 && !latest.current && onPlan) startMarquee(event);
      else close();
      // 按 B 後圖面上的燈具不接收這次按下；點其他地方則照常操作
      if (!onPlan && event.button === 0) return;
      event.preventDefault();
      event.stopPropagation();
    }
    function move(event: PointerEvent) {
      const current = latest.current;
      if (!current) return;
      const distance = Math.hypot(
        event.clientX - current.from.clientX,
        event.clientY - current.from.clientY,
      );
      if (current.box || distance >= dragThreshold)
        update({ ...current, box: boxOf(current.from, event) });
    }
    function up() {
      const ended = latest.current;
      if (!ended) return;
      close();
      if (ended.box) onFinish(ended.box, ended.how);
      else ended.onClick?.();
    }
    function key(event: KeyboardEvent) {
      if (event.code === 'Escape') close();
      event.preventDefault();
      event.stopPropagation();
    }
    function menu(event: MouseEvent) {
      event.preventDefault();
    }
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', close);
    window.addEventListener('contextmenu', menu);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', close);
      window.removeEventListener('contextmenu', menu);
      window.removeEventListener('keydown', key, true);
    };
  });

  const box = marquee?.box;
  return {
    marquee: box && { box, how: marquee.how },
    armed: armed && !marquee,
    armMarquee: () => setArmed(true),
    startMarquee,
  };
}
