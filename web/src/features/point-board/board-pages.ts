import type { Equipment, IoData, PagePlacement } from '@/features/io/io';
import { loadSiteConfig } from '@/features/site/site-floor-store';
import { isBoardPage, type SiteFloor } from '@/features/site/site-floors';
import { isConfigured } from '@/features/subsystems/preview-subsystems';
import { orderedSubsystems } from '@/features/subsystems/subsystem-order';
import { initialBoard, loadBoardContext } from './board-context';
import { isOnBoard, placeItem, type BoardItem } from './point-board';
import { savePointBoard } from './point-board-store';

/** 某子系統的一張點位總表；內容依子系統與頁面各自保存。 */
export type BoardPageRef = {
  readonly subsystemId: string;
  readonly subsystemName: string;
  readonly page: SiteFloor;
};

/** 已啟用子系統配置的所有點位總表，依子系統順序。 */
export function boardPages(): BoardPageRef[] {
  const subsystems = orderedSubsystems().filter(({ id }) => isConfigured(id));
  const config = loadSiteConfig(subsystems.map(({ id }) => id));
  return subsystems.flatMap(({ id, name }) =>
    config.floors
      .filter(
        (page) =>
          isBoardPage(page) &&
          (config.subsystemFloors[id] ?? []).includes(page.id),
      )
      .map((page) => ({ subsystemId: id, subsystemName: name, page })),
  );
}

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
  data: IoData,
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
    { subsystemId: equipment.subsystemId, pageId: equipment.floorId },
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
