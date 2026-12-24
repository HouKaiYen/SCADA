import { api, send } from '@/shared/api';
import {
  operationQuery,
  type OperationEntry,
  type RecordFilter,
} from '../model/operation-log';

type Client = typeof api;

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
