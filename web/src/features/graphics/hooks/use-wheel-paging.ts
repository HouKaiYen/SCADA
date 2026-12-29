import { useEffect, useRef, type RefObject } from 'react';

/** 累積多少捲動量算一格；滑鼠滾輪一格約 100，觸控板會拆成許多小段 */
const stepDistance = 60;
/** 換頁後暫停的毫秒數，避免一次滑動跳過好幾頁，也讓換頁動畫播完 */
const pauseMs = 180;
/** 停頓超過這段毫秒數，才算新的一次滾動 */
const idleMs = 500;
const typing = 'input:not([type=checkbox], [type=radio]), textarea, select';

/** 清單由左到右排列（窄螢幕）時，滾輪留給網頁捲動。 */
function isVertical([first, second]: NodeListOf<HTMLElement>) {
  return Boolean(first && second && first.offsetLeft === second.offsetLeft);
}

/** 游標所在的內容往這個方向還能捲動。 */
function canScroll(target: Element, deltaY: number) {
  for (
    let element: Element | null = target;
    element;
    element = element.parentElement
  ) {
    const page = element === document.documentElement;
    if (!page && !/auto|scroll/.test(getComputedStyle(element).overflowY))
      continue;
    const room =
      deltaY < 0
        ? element.scrollTop
        : element.scrollHeight - element.clientHeight - element.scrollTop;
    if (room > 1) return true;
  }
  return false;
}

/**
 * 滾動滾輪時，往上或往下移動一個項目；到頭尾停住。
 * 在清單上一律換項目；在範圍內的其他地方先捲動內容，沒有內容可捲才換。
 */
export function useWheelPaging({
  list,
  area = list,
  onStep,
}: {
  list: RefObject<HTMLElement | null>;
  area?: RefObject<HTMLElement | null>;
  onStep: (direction: 1 | -1) => void;
}) {
  const step = useRef(onStep);
  useEffect(() => {
    step.current = onStep;
  });

  useEffect(() => {
    const element = area.current;
    if (!element) return;
    let travelled = 0;
    let lastEvent = -Infinity;
    let pausedUntil = -Infinity;
    // 這一次滾動已用來捲內容；捲到底後停一下再滾才換頁
    let scrolling = false;

    const onWheel = (event: WheelEvent) => {
      const { target } = event;
      if (event.defaultPrevented || !(target instanceof Element)) return;
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY))
        return;
      const names = list.current;
      if (!names || !isVertical(names.querySelectorAll('button'))) return;

      const now = performance.now();
      if (now - lastEvent > idleMs) scrolling = false;
      if (now - lastEvent > idleMs || travelled * event.deltaY < 0)
        travelled = 0;
      lastEvent = now;
      if (!names.contains(target)) {
        scrolling ||= canScroll(target, event.deltaY);
        if (
          scrolling ||
          target.closest('dialog') ||
          element.querySelector(':focus')?.matches(typing)
        )
          return;
      }
      event.preventDefault();
      if (now < pausedUntil) return;
      // 有些瀏覽器以行數回報，每次就是一格
      travelled +=
        event.deltaMode === WheelEvent.DOM_DELTA_PIXEL
          ? event.deltaY
          : Math.sign(event.deltaY) * stepDistance;
      if (Math.abs(travelled) < stepDistance) return;
      const direction = travelled > 0 ? 1 : -1;
      travelled = 0;
      pausedUntil = now + pauseMs;
      step.current(direction);
    };
    // React 的 onWheel 無法攔下網頁捲動，需自行登記
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [list, area]);
}
