import { boardPages, type BoardPageRef } from '@/features/site';
import { initialBoard, loadBoardContext } from './board-context';
import { isOnBoard, placeItem, type BoardItem } from './point-board';
import { savePointBoard } from '../api/point-board-store';

const boardOf = ({ subsystemId, page }: BoardPageRef) =>
  initialBoard(loadBoardContext(), subsystemId, page.id);

export const boardShows = (ref: BoardPageRef, item: BoardItem) =>
  isOnBoard(boardOf(ref), item);

/** 與圖控共用同一份內容：勾選等於在圖控加入一格。 */
export function setBoardShows(
  ref: BoardPageRef,
  item: BoardItem,
  shown: boolean,
) {
  savePointBoard(
    ref.subsystemId,
    ref.page.id,
    placeItem(boardOf(ref), item, shown, {
      id: crypto.randomUUID(),
      title: '未分區',
    }),
  );
}

/** 各點位總表放置的警報群組，依子系統順序；用於決定群組警報的目標。 */
export const boardGroups = () =>
  boardPages().map((ref) => ({
    subsystemId: ref.subsystemId,
    pageId: ref.page.id,
    groups: initialBoard(loadBoardContext(), ref.subsystemId, ref.page.id)
      .flatMap(({ items }) => items)
      .filter(({ kind }) => kind === 'group')
      .map(({ id }) => id),
  }));
