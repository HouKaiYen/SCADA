import { arrangeTiles, columnsOf, displayOf, rectOf } from './board-grid';
import { itemKey, type PointBoard } from './point-board';
import { findTile, gridPitch, tileMinSpan } from './tile-measure';

/**
 * 依畫面上實際的文字寬度重新排列一個分區：格子至少為顯示方式的預設大小，
 * 並加大到名稱與狀態不被截斷、卡片不需捲動（寬度以欄數為上限）。不改變分區的位置與大小。
 */
export function autoArrange(board: PointBoard, sectionId: string): PointBoard {
  const section = board.find(({ id }) => id === sectionId);
  if (!section) return board;
  const columns = columnsOf(section);
  // 只排分區內的格子，分區的位置與大小不變；內容超出時在分區內捲動
  return arrangeTiles(board, sectionId, (item) => {
    const display = displayOf(section, item);
    const base = rectOf(section, { ...item, at: undefined });
    const found = findTile(sectionId, itemKey(item));
    if (display === 'icon' || !found) return base;
    const pitch = gridPitch(found.grid, columns);
    // 卡片沿用目前大小，至少放得下內容
    const current = display === 'card' ? (item.at ?? base) : base;
    const width = Math.max(
      current.w,
      tileMinSpan(found.tile, display, pitch, current.w).w,
    );
    const min = tileMinSpan(found.tile, display, pitch, width);
    return { w: width, h: Math.max(current.h, min.h) };
  });
}

/** 整頁每個分區都自動排版。 */
export const autoArrangeAll = (board: PointBoard) =>
  board.reduce((next, { id }) => autoArrange(next, id), board);
