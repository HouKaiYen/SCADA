import { loadSiteConfig } from '../site/site-floor-store';
import { isBoardPage, type SiteFloor } from '../site/site-floors';
import { isConfigured } from '../subsystems/preview-subsystems';
import { orderedSubsystems } from '../subsystems/subsystem-order';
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
