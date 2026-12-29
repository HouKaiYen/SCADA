import { useCallback, useLayoutEffect, useState } from 'react';

/** 曲線框的最小高度：圖表最小高度加上圖例、操作說明與表格開關 */
const minBox = 260;

/** 框要多高才剛好填到視窗底部；trailing 是框以下的外層留白。 */
export const fillHeight = (
  viewport: number,
  top: number,
  trailing: number,
  min: number,
) => Math.max(min, Math.floor(viewport - top - trailing));

/** 框以下各層的下緣留白與框線。 */
function trailingSpace(element: HTMLElement) {
  let total = 0;
  for (let node = element.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    total +=
      (parseFloat(style.paddingBottom) || 0) +
      (parseFloat(style.borderBottomWidth) || 0);
  }
  return total;
}

/**
 * 讓曲線框填滿視窗剩下的高度（有沒有資料都一樣高），
 * 並回報框內繪圖區分到的高度給圖表。
 */
export function useFillHeight() {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [height, setHeight] = useState(minBox);
  const [plotHeight, setPlotHeight] = useState(180);
  const attach = useCallback((node: HTMLDivElement | null) => setBox(node), []);

  useLayoutEffect(() => {
    // jsdom 沒有版面與 ResizeObserver，維持預設高度
    if (!box || typeof ResizeObserver === 'undefined') return;
    let plot: Element | null = null;
    const measure = () => {
      const top = box.getBoundingClientRect().top + window.scrollY;
      setHeight(
        fillHeight(window.innerHeight, top, trailingSpace(box), minBox),
      );
      if (plot?.clientHeight) setPlotHeight(plot.clientHeight);
    };
    const sizes = new ResizeObserver(measure);
    // 框上方的內容改變時外層高度跟著變；圖表重建時改量新的繪圖區
    const watchPlot = () => {
      const next = box.querySelector('.chart__plot');
      if (next === plot) return;
      if (plot) sizes.unobserve(plot);
      plot = next;
      if (plot) sizes.observe(plot);
    };
    const content = new MutationObserver(watchPlot);
    content.observe(box, { childList: true, subtree: true });
    watchPlot();
    sizes.observe(box.parentElement!);
    window.addEventListener('resize', measure);
    return () => {
      content.disconnect();
      sizes.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [box]);

  return { attach, height, plotHeight };
}
