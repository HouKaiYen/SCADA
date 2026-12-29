// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SitePage } from '@/features/site';
import { GraphicFloorRail } from './GraphicBoard';

// 清單由下到上：畫面上由上而下為 3F、2F、1F
const pages = ['1F', '2F', '3F'].map(
  (name) => ({ id: name, name, planId: null }) as unknown as SitePage,
);
const scrollIntoView = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance'] });
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  scrollIntoView.mockClear();
});

function Rail({
  initial,
  onEdge,
}: {
  initial: string;
  onEdge?: (direction: 1 | -1) => void;
}) {
  const [selected, setSelected] = useState(initial);
  return (
    <GraphicFloorRail
      pages={pages}
      selectedId={selected}
      onSelect={({ id }) => setSelected(id)}
      onEdge={onEdge}
    />
  );
}

const rail = () => screen.getByRole('navigation', { name: '頁面' });
const current = () => screen.getByRole('button', { pressed: true }).textContent;
/** 隔一段時間再滾一格；傳回 false 表示已攔下網頁本身的捲動。 */
function roll(deltaY: number, options: WheelEventInit = {}, after = 1000) {
  vi.advanceTimersByTime(after);
  return fireEvent.wheel(rail(), { deltaY, ...options });
}

it('在頁面清單上滾一格換一頁，方向與清單排列相同', () => {
  render(<Rail initial="3F" />);
  expect(roll(100)).toBe(false);
  expect(current()).toBe('2F');
  roll(100);
  expect(current()).toBe('1F');
  roll(-100);
  expect(current()).toBe('2F');
  expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
});

it('到清單頭尾就停住並通知，不繞回另一端', () => {
  const onEdge = vi.fn();
  render(<Rail initial="2F" onEdge={onEdge} />);
  roll(100);
  expect(current()).toBe('1F');
  expect(onEdge).not.toHaveBeenCalled();
  expect(roll(100)).toBe(false);
  expect(current()).toBe('1F');
  expect(onEdge.mock.calls).toEqual([[1]]);
});

it('觸控板的連續小幅捲動累積到一格才換頁，不會一次跳過多頁', () => {
  render(<Rail initial="3F" />);
  roll(20);
  expect(current()).toBe('3F');
  for (let index = 0; index < 6; index += 1) roll(20, {}, 10);
  expect(current()).toBe('2F');
});

it('以行為單位回報的滾輪也是一格換一頁', () => {
  render(<Rail initial="3F" />);
  roll(3, { deltaMode: 1 });
  expect(current()).toBe('2F');
});

it('按住 Ctrl 縮放網頁或左右捲動時不換頁', () => {
  render(<Rail initial="3F" />);
  expect(roll(100, { ctrlKey: true })).toBe(true);
  expect(roll(10, { deltaX: 100 })).toBe(true);
  expect(current()).toBe('3F');
});

it('窄螢幕的頁面橫向排列時，滾輪維持捲動網頁', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(
    function (this: HTMLElement) {
      return this.textContent === '3F' ? 0 : 80;
    },
  );
  render(<Rail initial="3F" />);
  expect(roll(100)).toBe(true);
  expect(current()).toBe('3F');
});

function Workbench({ initial }: { initial: string }) {
  const area = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(initial);
  return (
    <div ref={area}>
      <GraphicFloorRail
        pages={pages}
        selectedId={selected}
        onSelect={({ id }) => setSelected(id)}
        wheelArea={area}
      />
      <div data-testid="content" style={{ overflowY: 'auto' }}>
        <p>平面圖</p>
        <input aria-label="溫度設定" />
        <dialog open>明細</dialog>
      </div>
    </div>
  );
}
/** 在內容區滾一格。 */
function rollContent(deltaY: number, after = 1000, text = '平面圖') {
  vi.advanceTimersByTime(after);
  return fireEvent.wheel(screen.getByText(text), { deltaY });
}

it('指定範圍後，在旁邊的內容區滾動也會換頁', () => {
  render(<Workbench initial="3F" />);
  expect(rollContent(100)).toBe(false);
  expect(current()).toBe('2F');
  rollContent(-100);
  expect(current()).toBe('3F');
});

it('內容還能捲動時先捲內容，捲到底停一下再滾才換頁', () => {
  render(<Workbench initial="3F" />);
  const content = screen.getByTestId('content');
  Object.defineProperties(content, {
    scrollHeight: { value: 900 },
    clientHeight: { value: 400 },
  });
  expect(rollContent(100)).toBe(true);
  content.scrollTop = 500;
  // 同一次滾動到底後繼續滾，不可突然換頁
  rollContent(100, 100);
  rollContent(100, 100);
  expect(current()).toBe('3F');
  rollContent(100);
  expect(current()).toBe('2F');
});

it('正在輸入或在彈出視窗內滾動時不換頁', () => {
  render(<Workbench initial="3F" />);
  rollContent(100, 1000, '明細');
  expect(current()).toBe('3F');
  screen.getByLabelText('溫度設定').focus();
  rollContent(100);
  expect(current()).toBe('3F');
});
