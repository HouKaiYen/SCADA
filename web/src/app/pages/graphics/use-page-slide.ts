import { useLayoutEffect, useRef } from 'react';
import type { SitePage } from '@/features/site';

const timing: KeyframeAnimationOptions = {
  duration: 170,
  easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)',
};

/** 換頁時內容回到最上方，並依清單方向滑入；pages 由下到上。套在內容區的元素上。 */
export function usePageSlide(pages: readonly SitePage[], pageId: string) {
  const content = useRef<HTMLDivElement>(null);
  const shown = useRef(pageId);
  useLayoutEffect(() => {
    const position = (page: string) => pages.findIndex(({ id }) => id === page);
    const lower = position(pageId) < position(shown.current);
    if (shown.current === pageId) return;
    shown.current = pageId;
    const element = content.current;
    if (!element) return;
    element.scrollTop = 0;
    if (
      typeof element.animate !== 'function' ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    element.animate(
      [
        { opacity: 0.3, transform: `translateY(${lower ? 140 : -140}px)` },
        { opacity: 1, transform: 'none' },
      ],
      timing,
    );
    // 滑入途中超出的部分不顯示，避免閃出捲軸
    element.parentElement?.animate(
      [{ overflow: 'clip' }, { overflow: 'clip' }],
      timing,
    );
  }, [pages, pageId]);
  return content;
}
