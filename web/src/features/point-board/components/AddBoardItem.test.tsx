// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import type { BoardContext } from '../model/board-context';
import type { BoardItem, PointBoard } from '../model/point-board';
import { AddItem } from './AddBoardItem';

afterEach(cleanup);

const context = {
  data: {
    equipment: [
      { id: 'ahu', name: 'AHU-01' },
      { id: 'lamp', name: '走廊燈' },
      { id: 'panel', name: '受信總機', subsystemId: 'fire', pageId: 'board' },
    ],
    points: [
      { id: 'temp', equipmentId: 'ahu', pointName: '回風溫度' },
      { id: 'run', equipmentId: 'ahu', pointName: '啟停' },
      { id: 'smoke', equipmentId: 'panel', pointName: '偵煙' },
    ],
  },
  groups: [{ id: 'g', name: '4F 火警' }],
  site: { label: ({ name }: { name: string }) => name },
} as unknown as BoardContext;
const ahu: BoardItem = { kind: 'equipment', id: 'ahu' };
const temp: BoardItem = { kind: 'point', id: 'temp' };

function open(
  board: PointBoard,
  placed: readonly BoardItem[],
  pageId = 'other',
) {
  const onAdd = vi.fn();
  render(
    <MemoryRouter>
      <AddItem
        context={context}
        board={board}
        placed={placed}
        section={board[1]}
        page={{ subsystemId: 'fire', pageId }}
        onAdd={onAdd}
      />
    </MemoryRouter>,
  );
  return onAdd;
}
const options = () =>
  screen
    .getAllByRole<HTMLOptionElement>('option')
    .map(({ textContent }) => textContent)
    .slice(1);
const sections = (first: BoardItem[], second: BoardItem[] = []): PointBoard => [
  { id: 'a', title: '未分區', items: first },
  { id: 'b', title: '4F', items: second },
];

it('設備與點位只列出「出現的頁面」選了這張總表的，並標示目前的分區', () => {
  const onAdd = open(sections([ahu, temp]), [ahu, temp]);
  expect(options()).toEqual([
    '4F 火警',
    'AHU-01（目前在 未分區）',
    '回風溫度（目前在 未分區）',
  ]);
  fireEvent.change(screen.getByRole('combobox'), {
    target: { value: 'point:temp' },
  });
  fireEvent.click(screen.getByRole('button', { name: '加入' }));
  expect(onAdd).toHaveBeenCalledWith(temp);
});

it('已在這個分區的不列出；移除後尚未儲存前仍可加回', () => {
  open(sections([], [ahu]), [ahu, temp]);
  expect(options()).toEqual(['4F 火警', '回風溫度']);
});

it('沒有可選的設備或點位時說明要先設定出現的頁面', () => {
  open(sections([]), []);
  expect(options()).toEqual(['4F 火警']);
  expect(screen.getByText(/出現的頁面/)).toBeTruthy();
  expect(
    screen
      .getByRole('link', { name: '前往「設備與點位」' })
      .getAttribute('href'),
  ).toBe('/engineering?step=points');
});

it('所在頁面是這張總表的設備與點位，未曾放上也可加入', () => {
  open(sections([]), [], 'board');
  expect(options()).toEqual(['4F 火警', '受信總機', '偵煙']);
});
