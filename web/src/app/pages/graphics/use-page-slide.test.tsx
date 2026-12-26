// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SitePage } from '@/features/site';
import { usePageSlide } from './use-page-slide';

// 清單由下到上：畫面上由上而下為 3F、2F、1F
const pages = ['1F', '2F', '3F'].map(
  (name) => ({ id: name, name, planId: null }) as unknown as SitePage,
);
const animate = vi.fn();
let reduced = false;

beforeEach(() => {
  reduced = false;
  animate.mockClear();
  Element.prototype.animate = animate;
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, 'animate');
});

function Page({ id }: { id: string }) {
  const content = usePageSlide(pages, id);
  return (
    <div>
      <div ref={content}>{id}</div>
    </div>
  );
}
/** 內容滑入的起點。 */
const starts = () =>
  animate.mock.calls
    .map(([frames]) => (frames as Keyframe[])[0]?.transform)
    .filter(Boolean);

it('剛開啟時不播放，換到下面的頁面由下往上滑入，換到上面的則相反', () => {
  const view = render(<Page id="3F" />);
  expect(animate).not.toHaveBeenCalled();
  view.rerender(<Page id="2F" />);
  expect(starts()).toEqual(['translateY(140px)']);
  view.rerender(<Page id="2F" />);
  expect(starts()).toHaveLength(1);
  view.rerender(<Page id="3F" />);
  expect(starts()[1]).toBe('translateY(-140px)');
});

it('系統設定減少動態效果時直接切換', () => {
  reduced = true;
  const view = render(<Page id="3F" />);
  view.rerender(<Page id="1F" />);
  expect(animate).not.toHaveBeenCalled();
});

it('換頁後從新頁面的最上方開始看', () => {
  const view = render(<Page id="3F" />);
  const content = view.getByText('3F');
  content.scrollTop = 200;
  view.rerender(<Page id="3F" />);
  expect(content.scrollTop).toBe(200);
  view.rerender(<Page id="2F" />);
  expect(content.scrollTop).toBe(0);
});
