import { groupRows, type AlarmGroup } from '@/features/alarms/alarm-groups';
import type { AlarmRow } from '@/features/alarms/alarm-rows';
import type { GroupStatus } from '@/features/alarms/group-state';
import { isFirePanel } from '@/features/io/fire-panel';

/** 一格：一個點位、一整台設備，或一個警報群組（視為一個點，狀態為正常或 N 點觸發）。 */
export type BoardItem = {
  readonly kind: 'point' | 'equipment' | 'group';
  readonly id: string;
  /** 另設的顯示方式；未設定時沿用分區 */
  readonly display?: TileDisplay;
  /** 在分區格線上的位置與大小；未設定時自動排入空格 */
  readonly at?: GridRect;
};

/** 圖示、圖示＋名稱、圖示＋名稱＋狀態、整張卡片（點位與開關可操作） */
export type TileDisplay = 'icon' | 'name' | 'status' | 'card';

/** 從 1 起算的欄、列，以及佔幾欄幾列 */
export type GridRect = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
};

/** 工程人員自訂的分區，例如「火警」「消防水」。 */
export type BoardSection = {
  readonly id: string;
  readonly title: string;
  /** 格線欄數；未設定時為預設欄數 */
  readonly columns?: number;
  /** 格子的預設顯示方式 */
  readonly display?: TileDisplay;
  /** 在整頁格線上的位置與大小；未設定時佔整列、依內容估算高度 */
  readonly layout?: GridRect;
  readonly items: readonly BoardItem[];
};

/** 點位總表：不用平面圖，依分區排列點位與警報群組。 */
export type PointBoard = readonly BoardSection[];

export const sameItem = (a: BoardItem, b: BoardItem) =>
  a.kind === b.kind && a.id === b.id;

export const itemKey = ({ kind, id }: BoardItem) => `${kind}:${id}`;

/** 尚未設定時的內容：消防先放入受信總機的警報群組，取代原本的受信總機頁。 */
export function defaultBoard(
  subsystemId: string,
  groups: readonly AlarmGroup[],
  rows: readonly AlarmRow[],
): PointBoard {
  if (subsystemId !== 'fire') return [];
  const panelGroups = groups.filter((group) =>
    groupRows(group, rows).some(({ equipment }) => isFirePanel(equipment)),
  );
  return panelGroups.length
    ? [
        {
          id: 'fire-panel',
          title: '受信總機',
          items: panelGroups.map(({ id }) => ({ kind: 'group', id })),
        },
      ]
    : [];
}

function move<T>(list: readonly T[], index: number, direction: 1 | -1) {
  const target = index + direction;
  if (index < 0 || target < 0 || target >= list.length) return list;
  const result = [...list];
  [result[index], result[target]] = [result[target], result[index]];
  return result;
}

const updateSection = (
  board: PointBoard,
  id: string,
  change: (section: BoardSection) => BoardSection,
) => board.map((section) => (section.id === id ? change(section) : section));

export const addSection = (
  board: PointBoard,
  title: string,
  id: string,
): PointBoard => [...board, { id, title, items: [] }];

export const renameSection = (board: PointBoard, id: string, title: string) =>
  updateSection(board, id, (section) => ({ ...section, title }));

export const removeSection = (board: PointBoard, id: string) =>
  board.filter((section) => section.id !== id);

export const moveSection = (
  board: PointBoard,
  id: string,
  direction: 1 | -1,
): PointBoard =>
  move(
    board,
    board.findIndex((section) => section.id === id),
    direction,
  );

export const isOnBoard = (board: PointBoard, item: BoardItem) =>
  board.some(({ items }) => items.some((entry) => sameItem(entry, item)));

/** 加到分區最後；整頁已有同一格時不變。 */
export const addItem = (
  board: PointBoard,
  sectionId: string,
  item: BoardItem,
): PointBoard =>
  isOnBoard(board, item)
    ? board
    : updateSection(board, sectionId, (section) => ({
        ...section,
        items: [...section.items, item],
      }));

export const removeItem = (
  board: PointBoard,
  sectionId: string,
  item: BoardItem,
) =>
  updateSection(board, sectionId, (section) => ({
    ...section,
    items: section.items.filter((entry) => !sameItem(entry, item)),
  }));

export function moveItem(
  board: PointBoard,
  sectionId: string,
  item: BoardItem,
  direction: 1 | -1,
): PointBoard {
  const section = board.find(({ id }) => id === sectionId);
  if (!section) return board;
  const items = move(
    section.items,
    section.items.findIndex((entry) => sameItem(entry, item)),
    direction,
  );
  return items === section.items
    ? board
    : updateSection(board, sectionId, (current) => ({ ...current, items }));
}

/** 移到其他分區的最後，保留顯示方式但清除位置；已在該分區時不變。 */
export function moveToSection(
  board: PointBoard,
  item: BoardItem,
  sectionId: string,
): PointBoard {
  const target = board.find(({ id }) => id === sectionId);
  if (!target || target.items.some((entry) => sameItem(entry, item)))
    return board;
  const moving = board
    .flatMap(({ items }) => items)
    .find((entry) => sameItem(entry, item));
  if (!moving) return board;
  // 位置只在原分區有意義
  const moved = { ...moving, at: undefined };
  return board.map((section) =>
    section.id === sectionId
      ? { ...section, items: [...section.items, moved] }
      : {
          ...section,
          items: section.items.filter((entry) => !sameItem(entry, item)),
        },
  );
}

/** 從「設備與點位」放上或拿下：放到第一個分區最後，沒有分區時先建立。 */
export function placeItem(
  board: PointBoard,
  item: BoardItem,
  shown: boolean,
  fallback: { readonly id: string; readonly title: string },
): PointBoard {
  if (!shown)
    return board.map((section) => ({
      ...section,
      items: section.items.filter((entry) => !sameItem(entry, item)),
    }));
  if (isOnBoard(board, item)) return board;
  const [first] = board;
  return first
    ? addItem(board, first.id, item)
    : [{ ...fallback, items: [item] }];
}

/** 拿掉已刪除的點位或群組。 */
export const pruneBoard = (
  board: PointBoard,
  exists: (item: BoardItem) => boolean,
): PointBoard =>
  board.map((section) => ({
    ...section,
    items: section.items.filter(exists),
  }));

export const boardStatusText = ({ state, active, offline }: GroupStatus) =>
  state === 'active'
    ? `${active.length} 點觸發${offline ? '，有離線' : ''}`
    : state === 'incomplete'
      ? `${offline} 點離線`
      : state === 'normal'
        ? '正常'
        : '無點位';
