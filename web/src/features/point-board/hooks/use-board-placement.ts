import { useQueries, useQueryClient } from '@tanstack/react-query';
import { allMessages, ConflictError } from '@/shared/api';
import type { BoardPlacement } from '@/features/equipment';
import { useAlarmGroups } from '@/features/alarms';
import { boardPages, type BoardPageRef } from '@/features/site';
import { pointBoardKey, pointBoardQuery } from '../api/point-board-api';
import { boardContent, loadBoardContext } from '../model/board-context';
import { boardGroups, setBoardShows } from '../model/board-pages';
import { isOnBoard } from '../model/point-board';

/** 所有點位總表目前的內容；尚未讀到的總表視為空白。 */
function useBoardContents() {
  const refs = boardPages();
  const results = useQueries({
    queries: refs.map((ref) => pointBoardQuery(ref.subsystemId, ref.page.id)),
  });
  // 預設的總表內容含警報群組，讀到後才算就緒
  const groupsReady = !!useAlarmGroups().data;
  const context = loadBoardContext();
  const stored = ({ subsystemId, page }: BoardPageRef) =>
    results[
      refs.findIndex(
        (ref) => ref.subsystemId === subsystemId && ref.page.id === page.id,
      )
    ]?.data;
  return {
    ready: (ref: BoardPageRef) => groupsReady && !!stored(ref),
    contents: (ref: BoardPageRef) => {
      const found = stored(ref);
      return found ? boardContent(context, ref.subsystemId, found) : [];
    },
  };
}

/** 「設備與點位」的總表勾選：讀寫伺服器上的同一份總表內容。 */
export function useBoardPlacement(): BoardPlacement {
  const client = useQueryClient();
  const { ready, contents } = useBoardContents();
  return {
    ready,
    shows: (ref, item) => isOnBoard(contents(ref), item),
    async setShows(ref, item, shown) {
      const key = pointBoardKey(ref.subsystemId, ref.page.id);
      try {
        client.setQueryData(key, await setBoardShows(ref, item, shown));
      } catch (error) {
        await client.invalidateQueries({ queryKey: key });
        throw new Error(
          error instanceof ConflictError && error.code !== 'lockedByOther'
            ? `${ref.page.name}已被其他人更新，已重新讀取，請再勾選一次。`
            : allMessages(error)
                .map(({ message }) => message)
                .join('；'),
          { cause: error },
        );
      }
    },
  };
}

/** 各點位總表放置的警報群組。 */
export function useBoardGroups() {
  const { contents } = useBoardContents();
  return boardGroups(contents);
}
