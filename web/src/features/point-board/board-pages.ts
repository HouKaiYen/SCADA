import type {
  Equipment,
  EquipmentData,
  PagePlacement,
} from '@/features/equipment';
import { boardPages, type BoardPageRef } from '@/features/site';
import { initialBoard, loadBoardContext } from './board-context';
import { isOnBoard, placeItem, type BoardItem } from './point-board';
import { savePointBoard } from './point-board-store';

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

/** 設備目前出現的頁面：所在頁面、另外放置的平面圖頁，以及放了設備或其點位的點位總表。 */
export function equipmentAppears(
  equipment: Equipment,
  data: EquipmentData,
): PagePlacement[] {
  const points = data.points.filter(
    ({ equipmentId }) => equipmentId === equipment.id,
  );
  const boards = boardPages()
    .filter(
      (ref) =>
        boardShows(ref, { kind: 'equipment', id: equipment.id }) ||
        points.some((point) =>
          boardShows(ref, { kind: 'point', id: point.id }),
        ),
    )
    .map(({ subsystemId, page }) => ({ subsystemId, pageId: page.id }));
  return [
    { subsystemId: equipment.subsystemId, pageId: equipment.pageId },
    ...(equipment.placements ?? []),
    ...points.flatMap((point) => point.placements ?? []),
    ...boards,
  ].filter(
    (entry, index, all) =>
      all.findIndex(
        (other) =>
          other.subsystemId === entry.subsystemId &&
          other.pageId === entry.pageId,
      ) === index,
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
