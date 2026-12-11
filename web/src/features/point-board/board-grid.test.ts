import { describe, expect, it } from 'vitest';
import {
  arrangeTiles,
  minSpan,
  defaultColumns,
  displayOf,
  placeTile,
  rectOf,
  setSectionColumns,
  setSectionDisplay,
  setTileDisplay,
  unplaceTile,
} from './board-grid';
import { moveToSection, type BoardItem, type PointBoard } from './point-board';

const a = { kind: 'group', id: 'a' } as const;
const b = { kind: 'point', id: 'b' } as const;
const board: PointBoard = [
  {
    id: 's',
    title: '火警',
    columns: 8,
    items: [{ ...a, at: { x: 1, y: 1, w: 2, h: 1 } }, b],
  },
  { id: 't', title: '消防水', items: [] },
];
const section = board[0];

describe('顯示方式', () => {
  it('格子沒有另設時沿用分區，分區沒有設定時為圖示＋名稱＋狀態', () => {
    expect(displayOf(section, b)).toBe('status');
    expect(displayOf({ ...section, display: 'icon' }, b)).toBe('icon');
    expect(
      displayOf({ ...section, display: 'icon' }, { ...b, display: 'card' }),
    ).toBe('card');
  });

  it('沒有位置時依顯示方式的預設大小自動排入', () => {
    expect(rectOf(section, b)).toEqual({ w: 2, h: 2 });
    expect(rectOf(section, { ...b, display: 'icon' })).toEqual({ w: 1, h: 1 });
    expect(rectOf(section, section.items[0])).toEqual({
      x: 1,
      y: 1,
      w: 2,
      h: 1,
    });
  });

  it('改分區預設不影響另設的格子', () => {
    const next = setSectionDisplay(board, 's', 'icon');
    expect(next[0].display).toBe('icon');
    expect(next[0].items.map((item) => item.display)).toEqual([
      undefined,
      undefined,
    ]);
  });

  it('改格子顯示方式時套用該方式的預設大小，位置不變', () => {
    const next = setTileDisplay(board, 's', a, 'card');
    expect(next[0].items[0]).toMatchObject({
      display: 'card',
      at: { x: 1, y: 1, w: 4, h: 6 },
    });
  });

  it('預設大小放不下時改為自動排入', () => {
    const narrow: PointBoard = [
      {
        ...section,
        columns: 3,
        items: [{ ...a, at: { x: 2, y: 1, w: 1, h: 1 } }],
      },
    ];
    expect(setTileDisplay(narrow, 's', a, 'card')[0].items[0].at).toBe(
      undefined,
    );
  });
});

describe('放在格線上', () => {
  it('放到空的位置', () => {
    const next = placeTile(board, 's', b, { x: 4, y: 2, w: 2, h: 2 });
    expect(next[0].items[1].at).toEqual({ x: 4, y: 2, w: 2, h: 2 });
  });

  it('與已放置的格子重疊時不變', () => {
    expect(placeTile(board, 's', b, { x: 2, y: 1, w: 2, h: 2 })).toBe(board);
  });

  it('可以留空格，也可移動自己而與原位置重疊', () => {
    expect(
      placeTile(board, 's', a, { x: 2, y: 1, w: 2, h: 1 })[0].items[0].at,
    ).toEqual({ x: 2, y: 1, w: 2, h: 1 });
  });

  it('超出欄數時往內收，寬度最多等於欄數', () => {
    expect(
      placeTile(board, 's', b, { x: 7, y: 3, w: 3, h: 1 })[0].items[1].at,
    ).toEqual({ x: 6, y: 3, w: 3, h: 1 });
    expect(
      placeTile(board, 's', b, { x: 0, y: 5, w: 20, h: 0 })[0].items[1].at,
    ).toEqual({ x: 1, y: 5, w: 8, h: 1 });
  });

  it('分區沒有設定欄數時使用預設欄數', () => {
    expect(board[1].columns).toBeUndefined();
    expect(defaultColumns).toBe(12);
  });
});

describe('分區欄數', () => {
  it('減少欄數時，放不下的格子改為自動排入', () => {
    const next = setSectionColumns(
      [
        {
          ...section,
          items: [
            { ...a, at: { x: 1, y: 1, w: 2, h: 1 } },
            { ...b, at: { x: 6, y: 1, w: 2, h: 1 } },
          ],
        },
      ],
      's',
      4,
    );
    expect(next[0].columns).toBe(4);
    expect(next[0].items.map((item) => item.at)).toEqual([
      { x: 1, y: 1, w: 2, h: 1 },
      undefined,
    ]);
  });
});

it('移到其他分區時清除位置，保留顯示方式', () => {
  const placed: PointBoard = [
    {
      ...section,
      items: [{ ...a, display: 'icon', at: { x: 1, y: 1, w: 1, h: 1 } }],
    },
    board[1],
  ];
  expect(moveToSection(placed, a, 't')[1].items).toEqual([
    { ...a, display: 'icon' },
  ]);
});

it('恢復自動排入時清除位置', () => {
  expect(unplaceTile(board, 's', a)[0].items[0].at).toBeUndefined();
});

describe('自動排版', () => {
  const tiles = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      kind: 'point',
      id: `p${index}`,
    })) as BoardItem[];
  const section = (items: BoardItem[], columns = 6) =>
    [{ id: 's', title: '', columns, items }] as PointBoard;

  it('依需要的寬度由左到右、由上而下排列，放不下就換列', () => {
    const next = arrangeTiles(section(tiles(3)), 's', () => ({ w: 3, h: 1 }));
    expect(next[0].items.map((item) => item.at)).toEqual([
      { x: 1, y: 1, w: 3, h: 1 },
      { x: 4, y: 1, w: 3, h: 1 },
      { x: 1, y: 2, w: 3, h: 1 },
    ]);
  });

  it('高的格子之後，較矮的格子補進旁邊的空位', () => {
    const items = tiles(3);
    const next = arrangeTiles(section(items, 4), 's', (item) =>
      item.id === 'p0' ? { w: 2, h: 2 } : { w: 2, h: 1 },
    );
    expect(next[0].items.map((item) => item.at)).toEqual([
      { x: 1, y: 1, w: 2, h: 2 },
      { x: 3, y: 1, w: 2, h: 1 },
      { x: 3, y: 2, w: 2, h: 1 },
    ]);
  });

  it('需要的寬度超過欄數時以欄數為上限', () => {
    const next = arrangeTiles(section(tiles(1), 4), 's', () => ({
      w: 9,
      h: 1,
    }));
    expect(next[0].items[0].at).toEqual({ x: 1, y: 1, w: 4, h: 1 });
  });
});

it('自動排版只排格子，不改分區的位置與大小', () => {
  const layout = { x: 13, y: 1, w: 12, h: 5 };
  const board = [
    {
      id: 's',
      title: '',
      columns: 6,
      layout,
      items: [{ kind: 'point', id: 'p' }] as BoardItem[],
    },
  ] as PointBoard;
  expect(arrangeTiles(board, 's', () => ({ w: 6, h: 9 }))[0].layout).toBe(
    layout,
  );
});

describe('最小大小', () => {
  // 欄距 50px（含間距 6px）、列距 50px
  const pitch = { column: 50, row: 50, gap: 6 };

  it('寬度至少放得下文字，高度至少放得下內容', () => {
    expect(
      minSpan({ width: 130, height: 90, wraps: false }, 144, pitch, 3),
    ).toEqual({ w: 3, h: 2 });
  });

  it('會換行的內容（卡片）變窄時，高度下限依比例提高', () => {
    expect(
      minSpan({ width: 40, height: 194, wraps: true }, 194, pitch, 2),
    ).toEqual({ w: 1, h: 9 });
    expect(
      minSpan({ width: 40, height: 194, wraps: true }, 194, pitch, 4),
    ).toEqual({ w: 1, h: 4 });
  });

  it('不換行的內容變窄時，高度下限不變', () => {
    expect(
      minSpan({ width: 40, height: 90, wraps: false }, 294, pitch, 1),
    ).toEqual({ w: 1, h: 2 });
  });

  it('至少 1×1', () => {
    expect(
      minSpan({ width: 0, height: 0, wraps: false }, 44, pitch, 1),
    ).toEqual({ w: 1, h: 1 });
  });
});
