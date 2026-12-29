import { useLayoutEffect, useRef } from 'react';
import type { SitePage } from '@/features/site';

const slideTiming: KeyframeAnimationOptions = {
  duration: 170,
  easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)',
};
const bounceTiming: KeyframeAnimationOptions = { duration: 280 };

const prefersReducedMotion = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 移動內容；途中超出的部分不顯示，避免閃出捲軸。 */
function move(
  element: HTMLElement,
  frames: Keyframe[],
  timing: KeyframeAnimationOptions,
) {
  element.parentElement?.animate(
    [{ overflow: 'clip' }, { overflow: 'clip' }],
    timing,
  );
  return element.animate(frames, timing);
}

/**
 * 圖控換頁的動畫，pages 由下到上；content 套在內容區的元素上。
 * 換頁時內容回到最上方，並依清單方向滑入；已在頭尾時以 bounce 推一下再彈回。
 */
export function usePageSlide(pages: readonly SitePage[], pageId: string) {
  const content = useRef<HTMLDivElement>(null);
  const shown = useRef(pageId);
  const bouncing = useRef<Animation>(undefined);

  useLayoutEffect(() => {
    const position = (page: string) => pages.findIndex(({ id }) => id === page);
    const lower = position(pageId) < position(shown.current);
    if (shown.current === pageId) return;
    shown.current = pageId;
    const element = content.current;
    if (!element) return;
    element.scrollTop = 0;
    if (typeof element.animate !== 'function' || prefersReducedMotion()) return;
    move(
      element,
      [
        { opacity: 0.3, transform: `translateY(${lower ? 140 : -140}px)` },
        { opacity: 1, transform: 'none' },
      ],
      slideTiming,
    );
  }, [pages, pageId]);

  /** 沒有下一頁可換；1 為往下滾，-1 為往上滾。 */
  function bounce(direction: 1 | -1) {
    const element = content.current;
    if (!element || typeof element.animate !== 'function') return;
    if (bouncing.current?.playState === 'running') return;
    bouncing.current = prefersReducedMotion()
      ? element.animate(
          [{ opacity: 1 }, { opacity: 0.6 }, { opacity: 1 }],
          bounceTiming,
        )
      : move(
          element,
          [
            { transform: 'none', easing: 'ease-out' },
            {
              transform: `translateY(${direction * -40}px)`,
              offset: 0.35,
              easing: 'cubic-bezier(0.3, 0, 0.2, 1)',
            },
            { transform: 'none' },
          ],
          bounceTiming,
        );
  }

  return { content, bounce };
}
