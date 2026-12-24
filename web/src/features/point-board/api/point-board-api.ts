import { queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';
import type { BoardSection, PointBoard } from '../model/point-board';

type Client = typeof api;

/** 伺服器保存的總表內容；尚未儲存過時版本 0、沒有分區。 */
export type StoredBoard = {
  readonly version: number;
  readonly sections: PointBoard;
};

/** 伺服器以 null 表示未設定，畫面的內容則省略該欄位。 */
const withoutNulls = <T>(value: unknown) =>
  JSON.parse(JSON.stringify(value), (_, item: unknown) =>
    item === null ? undefined : item,
  ) as T;

const toStored = (body: unknown): StoredBoard => {
  const { version, sections } = body as { version: number; sections: unknown };
  return {
    version: Number(version),
    sections: withoutNulls<BoardSection[]>(sections),
  };
};

const at = (subsystemId: string, pageId: string) => ({
  params: { path: { subsystemId, pageId } },
});

export async function loadPointBoard(
  subsystemId: string,
  pageId: string,
  client: Client = api,
) {
  return toStored(
    await send(
      client.GET(
        '/api/subsystem-graphics/{subsystemId}/pages/{pageId}/board',
        at(subsystemId, pageId),
      ),
    ),
  );
}

/** 整份取代總表內容；版本已被他人更新時丟出 ConflictError。 */
export async function savePointBoard(
  subsystemId: string,
  pageId: string,
  { version, sections }: StoredBoard,
  client: Client = api,
) {
  return toStored(
    await send(
      client.PUT('/api/subsystem-graphics/{subsystemId}/pages/{pageId}/board', {
        ...at(subsystemId, pageId),
        body: { version, sections } as never,
      }),
    ),
  );
}

export const pointBoardKey = (subsystemId: string, pageId: string) =>
  ['point-board', subsystemId, pageId] as const;

export const pointBoardQuery = (subsystemId: string, pageId: string) =>
  queryOptions({
    queryKey: pointBoardKey(subsystemId, pageId),
    queryFn: () => loadPointBoard(subsystemId, pageId),
    refetchOnWindowFocus: false,
    // 每次進入頁面都以伺服器目前的內容為準
    gcTime: 0,
  });
