import { useEffect, useRef, type RefObject } from 'react';

/** 累積多少捲動量算一格；滑鼠滾輪一格約 100，觸控板會拆成許多小段 */
const stepDistance = 60;
/** 換頁後暫停的毫秒數，避免一次滑動跳過好幾頁 */
const pauseMs = 150;
/** 停頓超過這段毫秒數就重新累積 */
const idleMs = 300;

/** 清單由左到右排列（窄螢幕）時，滾輪留給網頁捲動。 */
function isVertical([first, second]: NodeListOf<HTMLElement>) {
  return Boolean(first && second && first.offsetLeft === second.offsetLeft);
}

/** 在直向清單上滾動滾輪時，往上或往下移動一個項目；到頭尾停住。 */
export function useWheelPaging(
  container: RefObject<HTMLElement | null>,
  onStep: (direction: 1 | -1) => void,
) {
  const step = useRef(onStep);
  useEffect(() => {
    step.current = onStep;
  });

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let travelled = 0;
    let lastEvent = -Infinity;
    let pausedUntil = -Infinity;

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY))
        return;
      if (!isVertical(element.querySelectorAll('button'))) return;
      event.preventDefault();
      const now = performance.now();
      if (now - lastEvent > idleMs || travelled * event.deltaY < 0)
        travelled = 0;
      lastEvent = now;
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
  }, [container]);
}
