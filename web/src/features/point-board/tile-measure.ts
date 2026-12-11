import { minSpan } from './board-grid';
import type { TileDisplay } from './point-board';

/** 與 CSS 一致：格子左右內距、圖示寬度、圖示與文字的間距 */
const tilePadding = 12;
const markerWidth = 30;
const markerGap = 6;
/** 量測與實際排版的些微差異 */
const slack = 4;

export type GridPitch = {
  /** 欄距（欄寬加間距） */
  readonly column: number;
  /** 列距（列高加間距） */
  readonly row: number;
  readonly gap: number;
};

let canvas: HTMLCanvasElement | undefined;
function textWidth(element: Element | null) {
  if (!element?.textContent) return 0;
  canvas ??= document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return element.scrollWidth;
  context.font = getComputedStyle(element).font;
  return context.measureText(element.textContent).width;
}

/** 卡片內容完整顯示時，整格需要的高度：卡片最後一個內容的底端（含捲動中的部分）加下方內距。 */
function naturalHeight(tile: HTMLElement, card: Element) {
  const top = tile.getBoundingClientRect().top;
  const cardBox = card.getBoundingClientRect();
  const bottom = Math.max(
    cardBox.top,
    ...[...card.children].map(
      (child) => child.getBoundingClientRect().bottom + card.scrollTop,
    ),
  );
  const paddingBottom = parseFloat(getComputedStyle(card).paddingBottom) || 0;
  // 加上格子外框
  return bottom - top + paddingBottom + 2;
}

/** 內容完整顯示需要的寬高（像素）；卡片內容會換行。 */
function contentNeed(
  tile: HTMLElement,
  display: TileDisplay,
  pitch: GridPitch,
) {
  if (display === 'icon') return { width: 0, height: 0, wraps: false };
  const name = textWidth(tile.querySelector('.board-tile__body strong'));
  const status = textWidth(tile.querySelector('.board-tile__status'));
  if (display === 'card') {
    const card = tile.querySelector('.board-tile__card');
    // 標題列一行放圖示、名稱與狀態；高度為卡片內容實際的底端（不是目前格子的高度，否則有空白時無法縮小）
    return {
      width: tilePadding + markerWidth + markerGap * 2 + name + status + slack,
      height: card ? naturalHeight(tile, card) : tile.offsetHeight,
      wraps: true,
    };
  }
  // 名稱與狀態不換行，狀態在第二行
  const rows = display === 'status' ? 2 : 1;
  return {
    width:
      tilePadding + Math.max(markerWidth + markerGap + name, status) + slack,
    height: rows * pitch.row - pitch.gap,
    wraps: false,
  };
}

/**
 * 這一格在 targetW 欄寬時，不截斷文字、不需捲動的最小欄列。
 * 卡片內容會換行，先暫時設成目標寬度量出實際高度再還原，不用比例估算。
 */
export function tileMinSpan(
  tile: HTMLElement,
  display: TileDisplay,
  pitch: GridPitch,
  targetW: number,
) {
  if (display !== 'card')
    return minSpan(
      contentNeed(tile, display, pitch),
      tile.offsetWidth,
      pitch,
      targetW,
    );
  const previous = tile.style.width;
  tile.style.width = `${Math.max(1, targetW * pitch.column - pitch.gap)}px`;
  const need = contentNeed(tile, display, pitch);
  tile.style.width = previous;
  return minSpan({ ...need, wraps: false }, tile.offsetWidth, pitch, targetW);
}

/** 分區格線的欄距與列距（依畫面寬度）。 */
export function gridPitch(grid: Element, columns: number): GridPitch {
  const gap = 6;
  return { column: (grid.clientWidth + gap) / columns, row: 44 + gap, gap };
}

/** 在畫面上找到分區的格線與格子。 */
export function findTile(sectionId: string, key: string) {
  const grid = document.querySelector(
    `[data-section-id="${CSS.escape(sectionId)}"] .board-grid`,
  );
  const tile = grid?.querySelector<HTMLElement>(
    `[data-item-key="${CSS.escape(key)}"]`,
  );
  return grid && tile ? { grid, tile } : undefined;
}

/** 輸入寬高時的下限：先定寬度，再依寬度決定高度下限；畫面上找不到格子時不限制。 */
export function boundToContent<T extends { w: number; h: number }>(
  sectionId: string,
  key: string,
  display: TileDisplay,
  columns: number,
  rect: T,
): T {
  const found = findTile(sectionId, key);
  if (!found) return rect;
  const pitch = gridPitch(found.grid, columns);
  const w = Math.max(rect.w, tileMinSpan(found.tile, display, pitch, rect.w).w);
  return {
    ...rect,
    w,
    h: Math.max(rect.h, tileMinSpan(found.tile, display, pitch, w).h),
  };
}
