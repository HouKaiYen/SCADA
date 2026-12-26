import {
  collectRecords,
  exportRange,
  type ExportContext,
} from '@/features/record-export';
import { api, send } from '@/shared/api';
import {
  operationQuery,
  type OperationEntry,
  type RecordFilter,
} from '../model/operation-log';

type Client = typeof api;

/** 匯出每批讀取的筆數（伺服器上限）。 */
const exportPageSize = 200;

export type OperationPage = {
  readonly items: readonly OperationEntry[];
  /** 下一頁（較舊）的游標；沒有更舊的紀錄時為 null */
  readonly next: string | null;
};

/** 操作紀錄，新的在前；只列出可查看設備的紀錄。 */
export async function loadOperations(
  filter: RecordFilter,
  before?: string,
  client: Client = api,
): Promise<OperationPage> {
  const body: unknown = await send(
    client.GET('/api/operation-log', {
      params: { query: operationQuery(filter, before) },
    }),
  );
  return body as OperationPage;
}

/** 匯出用：依目前條件讀到最舊的一筆，只含按下匯出前的紀錄。 */
export async function loadAllOperations(
  filter: RecordFilter,
  { at, signal, onProgress }: ExportContext,
) {
  const query = operationQuery(filter, undefined);
  const range = exportRange(at, query.from, query.to);
  if (range.empty) return [];
  return collectRecords<OperationEntry, string>({
    load: async (before) =>
      (await send(
        api.GET('/api/operation-log', {
          params: {
            query: {
              ...query,
              to: range.to,
              limit: exportPageSize,
              ...(before && { before }),
            },
          },
          signal,
        }),
      )) as unknown as OperationPage,
    key: (item) => item.id,
    signal,
    onProgress,
  });
}
