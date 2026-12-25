import { boardPages, type BoardPageRef } from '@/features/site';
import { loadPointBoard, savePointBoard } from '../api/point-board-api';
import { boardContent, loadBoardContext } from './board-context';
import { isOnBoard, placeItem, type BoardItem } from './point-board';

/**
 * 「設備與點位」的勾選：與圖控改同一份內容，等於在圖控加入或移除一格。
 * 以伺服器最新的內容修改；讀取後又被他人儲存時丟出 ConflictError。
 */
export async function setBoardShows(
  { subsystemId, page }: BoardPageRef,
  item: BoardItem,
  shown: boolean,
) {
  const stored = await loadPointBoard(subsystemId, page.id);
  const board = boardContent(loadBoardContext(), subsystemId, stored);
  if (isOnBoard(board, item) === shown) return stored;
  return savePointBoard(subsystemId, page.id, {
    version: stored.version,
    sections: placeItem(board, item, shown, {
      id: crypto.randomUUID(),
      title: '未分區',
    }),
  });
}

/** 各點位總表放置的警報群組，依子系統順序；用於決定群組警報的目標。 */
export const boardGroups = (
  contents: (ref: BoardPageRef) => ReturnType<typeof boardContent>,
) =>
  boardPages().map((ref) => ({
    subsystemId: ref.subsystemId,
    pageId: ref.page.id,
    groups: contents(ref)
      .flatMap(({ items }) => items)
      .filter(({ kind }) => kind === 'group')
      .map(({ id }) => id),
  }));
