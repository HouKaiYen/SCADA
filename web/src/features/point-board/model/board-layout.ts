import { columnsOf, overlaps, rectOf } from './board-grid';
import type { BoardSection, GridRect, PointBoard } from './point-board';
import { narrowOrder } from './narrow-order';

/** 整頁格線：固定欄數與列高，與 CSS 的 --page-row、--page-gap 一致 */
export const pageColumns = 24;
export const pageRow = 16;
export const pageGap = 8;

/** 分區格子的列高與間距，與 BoardGridEditor 一致 */
const tileRow = 44;
const tileGap = 6;
/** 分區標題、內距等固定高度 */
const sectionChrome = 60;

/** 依內容估算分區需要幾列（整頁格線），至少兩列。 */
export function estimateRows(section: BoardSection): number {
  const columns = columnsOf(section);
  const rects = section.items.map((item) => rectOf(section, item));
  const placedBottom = Math.max(
    0,
    ...rects.map((rect) => ('y' in rect ? rect.y + rect.h - 1 : 0)),
  );
  const area = rects.reduce((sum, rect) => sum + rect.w * rect.h, 0);
  const tileRows = Math.max(
    placedBottom,
    Math.ceil(area / columns),
    ...rects.map(({ h }) => h),
  );
  const height =
    sectionChrome + (tileRows ? tileRows * (tileRow + tileGap) - tileGap : 0);
  return Math.max(2, Math.ceil((height + pageGap) / (pageRow + pageGap)));
}

/** 已放置時為位置與大小；未放置時佔整列、高度依內容估算，由格線自動排入。 */
export const sectionRect = (
  section: BoardSection,
): GridRect | { w: number; h: number } =>
  section.layout ?? { w: pageColumns, h: estimateRows(section) };

/** 收進整頁欄數：超出右邊時縮小寬度（拖到右側即可並排），不往左推。 */
export function fitSection(rect: GridRect): GridRect {
  const x = Math.min(Math.max(1, Math.round(rect.x)), pageColumns);
  return {
    x,
    y: Math.max(1, Math.round(rect.y)),
    w: Math.min(Math.max(1, Math.round(rect.w)), pageColumns - x + 1),
    h: Math.max(1, Math.round(rect.h)),
  };
}

/** 放到整頁格線上；與其他已放置的分區重疊時不變。 */
export function placeSection(
  board: PointBoard,
  sectionId: string,
  rect: GridRect,
): PointBoard {
  const layout = fitSection(rect);
  const blocked = board.some(
    (other) =>
      other.id !== sectionId && other.layout && overlaps(other.layout, layout),
  );
  if (blocked || !board.some(({ id }) => id === sectionId)) return board;
  return board.map((section) =>
    section.id === sectionId ? { ...section, layout } : section,
  );
}

/** 清除位置，改為依序自動排列。 */
export const unplaceSection = (
  board: PointBoard,
  sectionId: string,
): PointBoard =>
  board.map((section) =>
    section.id === sectionId ? { ...section, layout: undefined } : section,
  );

/** 分區在整頁格線上的位置；未放置時只指定跨幾欄幾列。 */
export function sectionStyle(section: BoardSection) {
  const rect = sectionRect(section);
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
