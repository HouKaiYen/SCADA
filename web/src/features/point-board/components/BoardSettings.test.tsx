// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import type { BoardContext } from '../model/board-context';
import type { PointBoard } from '../model/point-board';
import { SectionSettings } from './SectionSettings';
import { TileSettings } from './TileSettings';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const context = {
  data: {
    equipment: [
      { id: 'ahu', name: 'AHU-01' },
      { id: 'lamp', name: '走廊燈' },
    ],
    points: [],
  },
  rows: [],
  groups: [],
  site: {
    label: ({ name }: { name: string }) => name,
    subsystemName: () => '空調',
    pageName: () => '1F',
  },
} as unknown as BoardContext;
const ahu = { kind: 'equipment', id: 'ahu' } as const;
const lamp = {
  kind: 'equipment',
  id: 'lamp',
  at: { x: 1, y: 1, w: 2, h: 2 },
} as const;
const board: PointBoard = [
  { id: 'a', title: '一區', items: [ahu, lamp] },
  { id: 'b', title: '二區', items: [] },
];

const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>('button', { name });
const select = (name: string | RegExp) =>
  screen.getByRole('combobox', { name });

function openTile(item: typeof ahu | typeof lamp) {
  const onChange = vi.fn<(next: PointBoard) => void>();
  const onDone = vi.fn();
  render(
    <TileSettings
      context={context}
      board={board}
      section={board[0]}
      item={item}
      onChange={onChange}
      onDone={onDone}
    />,
  );
  return { onChange, onDone, last: () => onChange.mock.lastCall![0] };
}

it('自動排入的格子可改顯示方式、順序、移到其他分區與移除', () => {
  const { last, onDone } = openTile(ahu);
  expect(screen.getByRole('group', { name: 'AHU-01 設定' })).toBeTruthy();
  expect(screen.getByText(/自動排入空格/)).toBeTruthy();
  expect(button('往前').disabled).toBe(true);

  fireEvent.change(select('顯示方式'), { target: { value: 'card' } });
  expect(last()[0].items[0].display).toBe('card');
  fireEvent.click(button('往後'));
  expect(last()[0].items.map(({ id }) => id)).toEqual(['lamp', 'ahu']);
  fireEvent.change(select('AHU-01 移到其他分區'), { target: { value: 'b' } });
  expect(last()[1].items.map(({ id }) => id)).toEqual(['ahu']);
  fireEvent.click(button('移除'));
  expect(last()[0].items.map(({ id }) => id)).toEqual(['lamp']);
  expect(onDone).toHaveBeenCalledTimes(2);
});

it('已固定位置的格子可改欄列寬高或改回自動', () => {
  const { last } = openTile(lamp);
  fireEvent.change(screen.getByRole('spinbutton', { name: '欄' }), {
    target: { value: '3' },
  });
  expect(last()[0].items[1].at?.x).toBe(3);
  fireEvent.click(button('改為自動排入'));
  expect(last()[0].items[1].at).toBeUndefined();
});

function openSection(current: PointBoard, index = 0) {
  const onChange = vi.fn<(next: PointBoard) => void>();
  const onRemoved = vi.fn();
  render(
    <MemoryRouter>
      <SectionSettings
        context={context}
        board={current}
        placed={[]}
        section={current[index]}
        page={{ subsystemId: 'fire', pageId: 'board' }}
        onChange={onChange}
        onRemoved={onRemoved}
      />
    </MemoryRouter>,
  );
  return { onChange, onRemoved, last: () => onChange.mock.lastCall![0] };
}

it('分區可改標題、欄數、顯示方式與順序', () => {
  const { last } = openSection(board);
  fireEvent.change(screen.getByRole('textbox', { name: '分區標題' }), {
    target: { value: '改名' },
  });
  expect(last()[0].title).toBe('改名');
  fireEvent.change(select('欄數'), { target: { value: '8' } });
  expect(last()[0].columns).toBe(8);
  fireEvent.change(select('預設顯示'), { target: { value: 'name' } });
  expect(last()[0].display).toBe('name');
  expect(button('一區 往前').disabled).toBe(true);
  fireEvent.click(button('一區 往後'));
  expect(last().map(({ id }) => id)).toEqual(['b', 'a']);
  expect(screen.getByText(/佔整列、高度依內容/)).toBeTruthy();
});

it('固定位置的分區可改寬度或改回自動排列', () => {
  const { last } = openSection([
    { ...board[0], layout: { x: 1, y: 1, w: 6, h: 4 } },
    board[1],
  ]);
  fireEvent.change(screen.getByRole('spinbutton', { name: '寬' }), {
    target: { value: '5' },
  });
  expect(last()[0].layout?.w).toBe(5);
  fireEvent.click(button('改為自動排列'));
  expect(last()[0].layout).toBeUndefined();
});

it('刪除有格子的分區先確認', () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const { onChange, onRemoved, last } = openSection(board);
  fireEvent.click(button('刪除分區'));
  expect(confirm).toHaveBeenCalledWith('刪除「一區」及其中 2 格？');
  expect(onChange).not.toHaveBeenCalled();

  confirm.mockReturnValue(true);
  fireEvent.click(button('刪除分區'));
  expect(last().map(({ id }) => id)).toEqual(['b']);
  expect(onRemoved).toHaveBeenCalled();
});
