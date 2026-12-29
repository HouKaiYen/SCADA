import {
  sameItem,
  type BoardItem,
  type BoardSection,
  type GridRect,
  type PointBoard,
  type TileDisplay,
} from './point-board';
import { narrowOrder } from './narrow-order';

export const defaultColumns = 12;
export const defaultDisplay: TileDisplay = 'status';

/** 各顯示方式的預設大小（欄、列） */
const spans: Record<TileDisplay, { w: number; h: number }> = {
  icon: { w: 1, h: 1 },
  name: { w: 2, h: 1 },
  status: { w: 2, h: 2 },
  card: { w: 4, h: 6 },
};

export const columnsOf = (section: BoardSection) =>
  section.columns ?? defaultColumns;

export const displayOf = (section: BoardSection, item: BoardItem) =>
  item.display ?? section.display ?? defaultDisplay;

/** 已放置時為位置與大小；未放置時只有預設大小，由格線自動排入。 */
export const rectOf = (
  section: BoardSection,
  item: BoardItem,
): GridRect | { w: number; h: number } =>
  item.at ?? spans[displayOf(section, item)];

export const overlaps = (a: GridRect, b: GridRect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** 收進欄數之內：寬度最多等於欄數，超出右邊時往左移。 */
export function clamp(rect: GridRect, columns: number): GridRect {
  const w = Math.min(Math.max(1, Math.round(rect.w)), columns);
  const h = Math.max(1, Math.round(rect.h));
  const x = Math.min(Math.max(1, Math.round(rect.x)), columns - w + 1);
  const y = Math.max(1, Math.round(rect.y));
  return { x, y, w, h };
}

const fits = (section: BoardSection, item: BoardItem, rect: GridRect) =>
  rect.x + rect.w - 1 <= columnsOf(section) &&
  section.items.every(
    (other) => sameItem(other, item) || !other.at || !overlaps(other.at, rect),
  );

const updateItems = (
  board: PointBoard,
  sectionId: string,
  change: (section: BoardSection) => BoardSection['items'],
): PointBoard =>
  board.map((section) =>
    section.id === sectionId ? { ...section, items: change(section) } : section,
  );

/** 放到格線上的位置；與其他已放置的格子重疊時不變。 */
export function placeTile(
  board: PointBoard,
  sectionId: string,
  item: BoardItem,
  rect: GridRect,
): PointBoard {
  const section = board.find(({ id }) => id === sectionId);
  if (!section) return board;
  const at = clamp(rect, columnsOf(section));
  if (!fits(section, item, at)) return board;
  return updateItems(board, sectionId, ({ items }) =>
    items.map((entry) => (sameItem(entry, item) ? { ...entry, at } : entry)),
  );
}

/** 改格子的顯示方式（undefined 為沿用分區），套用該方式的預設大小；放不下時改為自動排入。 */
export function setTileDisplay(
  board: PointBoard,
  sectionId: string,
  item: BoardItem,
  display: TileDisplay | undefined,
): PointBoard {
  const section = board.find(({ id }) => id === sectionId);
  if (!section) return board;
  return updateItems(board, sectionId, ({ items }) =>
    items.map((entry) => {
      if (!sameItem(entry, item)) return entry;
      const next = { ...entry, display };
      if (!entry.at) return next;
      const at = { ...entry.at, ...spans[displayOf(section, next)] };
      return fits(section, entry, at)
        ? { ...next, at }
        : { ...next, at: undefined };
    }),
  );
}

export const setSectionDisplay = (
  board: PointBoard,
  sectionId: string,
  display: TileDisplay,
): PointBoard =>
  board.map((section) =>
    section.id === sectionId ? { ...section, display } : section,
  );

/** 改欄數；放不下的格子改為自動排入。 */
export const setSectionColumns = (
  board: PointBoard,
  sectionId: string,
  columns: number,
): PointBoard =>
  board.map((section) =>
    section.id === sectionId
      ? {
          ...section,
          columns,
          items: section.items.map((item) =>
            item.at && item.at.x + item.at.w - 1 > columns
              ? { ...item, at: undefined }
              : item,
          ),
        }
      : section,
  );

/** 格子在格線上的位置；未放置時只指定跨幾欄幾列，由格線自動排入空格。 */
export function gridStyle(section: BoardSection, item: BoardItem) {
  const rect = rectOf(section, item);
  return 'x' in rect
    ? {
        gridColumn: `${rect.x} / span ${rect.w}`,
        gridRow: `${rect.y} / span ${rect.h}`,
        order: narrowOrder(rect),
      }
    : {
        gridColumn: `span ${rect.w}`,
        gridRow: `span ${rect.h}`,
        order: narrowOrder(rect),
      };
}

/** 清除位置，改由格線自動排入。 */
export const unplaceTile = (
  board: PointBoard,
  sectionId: string,
  item: BoardItem,
): PointBoard =>
  updateItems(board, sectionId, ({ items }) =>
    items.map((entry) =>
      sameItem(entry, item) ? { ...entry, at: undefined } : entry,
    ),
  );

/**
 * 自動排版：每格依 spanOf 的大小（寬度以欄數為上限），
 * 依原本順序由左到右、由上而下放到第一個放得下的位置。
 */
export function arrangeTiles(
  board: PointBoard,
  sectionId: string,
  spanOf: (item: BoardItem) => { w: number; h: number },
): PointBoard {
  const section = board.find(({ id }) => id === sectionId);
  if (!section) return board;
  const columns = columnsOf(section);
  const placed: GridRect[] = [];
  const items = section.items.map((item) => {
    const span = spanOf(item);
    const w = Math.min(Math.max(1, span.w), columns);
    const h = Math.max(1, span.h);
    for (let y = 1; ; y++)
      for (let x = 1; x + w - 1 <= columns; x++) {
        const at = { x, y, w, h };
        if (placed.every((other) => !overlaps(other, at))) {
          placed.push(at);
          return { ...item, at };
        }
      }
  });
  return board.map((entry) =>
    entry.id === sectionId ? { ...entry, items } : entry,
  );
}

/**
 * 內容完整顯示所需的最小欄列。need 為目前寬度（currentWidth 像素）下內容需要的寬高；
 * 會換行的內容（卡片）變窄到 targetW 欄時，高度依比例提高。
 */
export function minSpan(
  need: { width: number; height: number; wraps: boolean },
  currentWidth: number,
  pitch: { column: number; row: number; gap: number },
  targetW: number,
): { w: number; h: number } {
  const targetWidth = targetW * pitch.column - pitch.gap;
  const height =
    need.wraps && targetWidth > 0
      ? need.height * Math.max(1, currentWidth / targetWidth)
      : need.height;
  return {
    w: Math.max(1, Math.ceil((need.width + pitch.gap) / pitch.column)),
    h: Math.max(1, Math.ceil((height + pitch.gap) / pitch.row)),
  };
}
