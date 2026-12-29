// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SitePage, SubsystemPages } from '../model/site-pages';
import { SubsystemPageMatrix } from './SubsystemPageMatrix';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const pages: SitePage[] = [
  { id: 'p1', name: '1F' },
  { id: 'p2', name: '2F' },
];
const subsystems = [
  { id: 'hvac', name: '空調' },
  { id: 'lighting', name: '照明' },
];

function show() {
  const onPagesChange = vi.fn<(value: SubsystemPages) => void>();
  const onOrderChange = vi.fn<(ids: string[]) => void>();
  render(
    <SubsystemPageMatrix
      pages={pages}
      subsystems={subsystems}
      subsystemPages={{}}
      enabled={{ hvac: true, lighting: true }}
      errors={{}}
      onPagesChange={onPagesChange}
      onEnabledChange={vi.fn()}
      onOrderChange={onOrderChange}
    />,
  );
  return { onPagesChange, onOrderChange };
}
const cell = (name: string) =>
  screen.getByRole('checkbox', { name }).closest('td')!;
/** jsdom 沒有版面與滑鼠事件類型：以事件屬性模擬拖曳。 */
const pointer = (target: Element | Window, type: string) =>
  fireEvent(
    target,
    Object.assign(new MouseEvent(type, { bubbles: true, button: 0 }), {
      pointerType: 'mouse',
    }),
  );
const hover = (target: Element) => {
  document.elementFromPoint = () => target;
};

describe('SubsystemPageMatrix', () => {
  it('拖曳塗選整個範圍，放開後一次送出', () => {
    const { onPagesChange } = show();
    pointer(cell('空調 1F'), 'pointerdown');
    hover(cell('照明 2F'));
    pointer(window, 'pointermove');
    expect(cell('照明 1F').dataset.painting).toBe('true');
    pointer(window, 'pointerup');
    expect(onPagesChange).toHaveBeenCalledOnce();
    expect(onPagesChange.mock.lastCall?.[0]).toEqual({
      hvac: ['p1', 'p2'],
      lighting: ['p1', 'p2'],
    });
  });

  it('拖曳中按 Esc 放棄', () => {
    const { onPagesChange } = show();
    pointer(cell('空調 1F'), 'pointerdown');
    hover(cell('照明 2F'));
    pointer(window, 'pointermove');
    fireEvent.keyDown(window, { key: 'Escape' });
    pointer(window, 'pointerup');
    expect(onPagesChange).not.toHaveBeenCalled();
    expect(cell('照明 1F').dataset.painting).toBeUndefined();
  });

  it('拖曳把手或按上下鍵調整順序', () => {
    const { onOrderChange } = show();
    const handle = screen.getByRole('button', { name: /^調整空調的順序/ });
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(onOrderChange.mock.lastCall?.[0]).toEqual(['lighting', 'hvac']);
    onOrderChange.mockClear();
    pointer(handle, 'pointerdown');
    hover(cell('照明 1F'));
    pointer(window, 'pointermove');
    expect(cell('照明 1F').closest('tr')!.dataset.drop).toBe('after');
    pointer(window, 'pointerup');
    expect(onOrderChange.mock.lastCall?.[0]).toEqual(['lighting', 'hvac']);
  });
});
