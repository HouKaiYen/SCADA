import { describe, expect, it } from 'vitest';
import type { AlarmGroup } from '@/features/alarms/alarm-groups';
import type { AlarmRow } from '@/features/alarms/alarm-rows';
import { emptyAlarm } from '@/features/equipment';
import {
  addItem,
  addSection,
  boardStatusText,
  defaultBoard,
  moveItem,
  moveSection,
  moveToSection,
  placeItem,
  pruneBoard,
  removeItem,
  removeSection,
  renameSection,
  type PointBoard,
} from './point-board';

const row = (key: string, firePanel: boolean): AlarmRow => ({
  key,
  condition: '動作',
  level: '重大',
  text: '',
  equipment: {
    id: key,
    name: key,
    subsystemId: 'fire',
    pageId: '3F',
    firePanel,
  },
  point: {
    id: key,
    addressId: key,
    equipmentId: key,
    pointName: key,
    writable: false,
    decode: { kind: 'bit' },
    offText: '',
    onText: '',
    unit: '',
    alarm: emptyAlarm,
  },
});
const group = (id: string, member: string): AlarmGroup => ({
  id,
  name: id,
  level: '重大',
  members: [member],
});
const rows = [row('偵煙', true), row('泵浦', false)];
const groups = [group('3F 火警', '偵煙'), group('泵浦群組', '泵浦')];

const board: PointBoard = [
  {
    id: 'a',
    title: '火警',
    items: [
      { kind: 'group', id: 'g1' },
      { kind: 'point', id: 'p1' },
    ],
  },
  { id: 'b', title: '消防水', items: [] },
];

describe('預設內容', () => {
  it('消防預設放入含受信總機點位的警報群組', () => {
    expect(defaultBoard('fire', groups, rows)).toEqual([
      {
        id: 'fire-panel',
        title: '受信總機',
        items: [{ kind: 'group', id: '3F 火警' }],
      },
    ]);
  });

  it('其他子系統從空白開始', () => {
    expect(defaultBoard('water', groups, rows)).toEqual([]);
  });
});

describe('分區', () => {
  it('新增在最後，可改名、移動與刪除', () => {
    const added = addSection(board, '新分區', 'c');
    expect(added.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    expect(renameSection(added, 'c', '電力')[2].title).toBe('電力');
    expect(moveSection(added, 'c', -1).map(({ id }) => id)).toEqual([
      'a',
      'c',
      'b',
    ]);
    expect(moveSection(added, 'a', -1)).toBe(added);
    expect(removeSection(added, 'a').map(({ id }) => id)).toEqual(['b', 'c']);
  });
});

describe('格子', () => {
  it('同一個點位或群組在整頁只會出現一次', () => {
    const next = addItem(board, 'b', { kind: 'point', id: 'p2' });
    expect(next[1].items).toEqual([{ kind: 'point', id: 'p2' }]);
    expect(addItem(next, 'b', { kind: 'group', id: 'g1' })).toBe(next);
  });

  it('點位與群組的 id 相同時視為不同格子', () => {
    expect(addItem(board, 'b', { kind: 'point', id: 'g1' })[1].items).toEqual([
      { kind: 'point', id: 'g1' },
    ]);
  });

  it('可在分區內前後移動與移除', () => {
    expect(
      moveItem(board, 'a', { kind: 'point', id: 'p1' }, -1)[0].items,
    ).toEqual([
      { kind: 'point', id: 'p1' },
      { kind: 'group', id: 'g1' },
    ]);
    expect(moveItem(board, 'a', { kind: 'point', id: 'p1' }, 1)).toBe(board);
    expect(
      removeItem(board, 'a', { kind: 'group', id: 'g1' })[0].items,
    ).toEqual([{ kind: 'point', id: 'p1' }]);
  });

  it('已刪除的點位或群組不再顯示', () => {
    expect(pruneBoard(board, ({ kind }) => kind === 'point')[0].items).toEqual([
      { kind: 'point', id: 'p1' },
    ]);
  });
});

describe('群組狀態文字', () => {
  const status = (
    state: 'none' | 'normal' | 'active' | 'incomplete',
    active: number,
    offline = 0,
  ) => ({ state, active: rows.slice(0, active), offline });

  it('依觸發與離線點數顯示', () => {
    expect(boardStatusText(status('active', 1, 1))).toBe('1 點觸發，有離線');
    expect(boardStatusText(status('incomplete', 0, 2))).toBe('2 點離線');
    expect(boardStatusText(status('normal', 0))).toBe('正常');
    expect(boardStatusText(status('none', 0))).toBe('無點位');
  });
});

describe('從設備與點位放上或拿下', () => {
  const fallback = { id: 'new', title: '未分區' };
  const item = { kind: 'equipment', id: 'fp-01' } as const;

  it('放到第一個分區最後；已在頁面上時不變', () => {
    const next = placeItem(board, item, true, fallback);
    expect(next[0].items.at(-1)).toEqual(item);
    expect(placeItem(next, item, true, fallback)).toBe(next);
  });

  it('還沒有分區時先建立一個', () => {
    expect(placeItem([], item, true, fallback)).toEqual([
      { id: 'new', title: '未分區', items: [item] },
    ]);
  });

  it('拿下時從所有分區移除', () => {
    expect(
      placeItem(board, { kind: 'point', id: 'p1' }, false, fallback)[0].items,
    ).toEqual([{ kind: 'group', id: 'g1' }]);
  });
});

describe('移到其他分區', () => {
  it('從原分區移除並加到目標分區最後', () => {
    const next = moveToSection(board, { kind: 'point', id: 'p1' }, 'b');
    expect(next.map(({ items }) => items)).toEqual([
      [{ kind: 'group', id: 'g1' }],
      [{ kind: 'point', id: 'p1' }],
    ]);
  });

  it('目標就是原分區時不變', () => {
    expect(moveToSection(board, { kind: 'point', id: 'p1' }, 'a')).toBe(board);
  });
});
