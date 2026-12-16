import type { PointBoard } from '../model/point-board';

/** 內容依子系統與頁面保存，同一頁給不同子系統用時各自設定。 */
const keyOf = (subsystemId: string, pageId: string) =>
  `scada-preview-point-board-${subsystemId}-${pageId}`;

/** 尚未儲存過時為 undefined。 */
export function loadPointBoard(
  subsystemId: string,
  pageId: string,
): PointBoard | undefined {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(keyOf(subsystemId, pageId)) ?? 'null',
    );
    return Array.isArray(value) ? (value as PointBoard) : undefined;
  } catch {
    return undefined;
  }
}

export function savePointBoard(
  subsystemId: string,
  pageId: string,
  board: PointBoard,
) {
  localStorage.setItem(keyOf(subsystemId, pageId), JSON.stringify(board));
}
