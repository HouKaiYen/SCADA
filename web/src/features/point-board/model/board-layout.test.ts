import { describe, expect, it } from 'vitest';
import {
  estimateRows,
  pageColumns,
  pageGap,
  pageRow,
  placeSection,
  sectionRect,
  unplaceSection,
} from './board-layout';
import type { PointBoard } from './point-board';

const tile = (id: string) => ({ kind: 'group', id }) as const;
const board: PointBoard = [
  {
    id: 'fire',
    title: '火警',
    layout: { x: 1, y: 1, w: 6, h: 4 },
    items: [tile('a')],
  },
  { id: 'fault', title: '故障', items: [tile('b'), tile('c')] },
];

describe('分區預設大小', () => {
  it('沒有設定位置時佔整列，高度依內容估算', () => {
    expect(sectionRect(board[1])).toEqual({
      w: pageColumns,
      h: estimateRows(board[1]),
    });
    expect(sectionRect(board[0])).toEqual({ x: 1, y: 1, w: 6, h: 4 });
  });

  it('格子越多、越高，估算的列數越多，至少兩列', () => {
    const empty = { id: 'e', title: '', items: [] };
    const many = {
      id: 'm',
      title: '',
      columns: 4,
      items: Array.from({ length: 12 }, (_, index) => tile(String(index))),
    };
    const tall = {
      id: 't',
      title: '',
      items: [{ ...tile('x'), at: { x: 1, y: 8, w: 1, h: 2 } }],
    };
    expect(estimateRows(empty)).toBeGreaterThanOrEqual(2);
    expect(estimateRows(many)).toBeGreaterThan(estimateRows(empty));
    const top = {
      ...tall,
      items: [{ ...tile('x'), at: { x: 1, y: 1, w: 1, h: 2 } }],
    };
    expect(estimateRows(tall)).toBeGreaterThan(estimateRows(top));
  });
});

it('格子很少時，估算的高度仍容得下最高的格子', () => {
  // 標題與內距 60，狀態格兩列 44×2＋間距 6
  const needed = 60 + 44 * 2 + 6;
  const rows = estimateRows({ id: 's', title: '', items: [tile('one')] });
  expect(rows * (pageRow + pageGap) - pageGap).toBeGreaterThanOrEqual(needed);
});

describe('放在整頁格線上', () => {
  it('整頁為 24 欄，可與其他分區左右並排', () => {
    expect(pageColumns).toBe(24);
    expect(
      placeSection(board, 'fault', { x: 7, y: 1, w: 6, h: 3 })[1].layout,
    ).toEqual({ x: 7, y: 1, w: 6, h: 3 });
  });

  it('與其他分區重疊時不變', () => {
    expect(placeSection(board, 'fault', { x: 5, y: 2, w: 4, h: 2 })).toBe(
      board,
    );
  });

  it('超出右邊時縮小寬度，方便拖到右側並排', () => {
    expect(
      placeSection(board, 'fault', { x: 13, y: 1, w: 24, h: 3 })[1].layout,
    ).toEqual({ x: 13, y: 1, w: 12, h: 3 });
    expect(
      placeSection(board, 'fault', { x: 30, y: 5, w: 6, h: 2 })[1].layout,
    ).toEqual({ x: 24, y: 5, w: 1, h: 2 });
  });

  it('恢復自動排列時清除位置', () => {
    expect(unplaceSection(board, 'fire')[0].layout).toBeUndefined();
  });
});
