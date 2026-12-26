import {
  collectRecords,
  exportRange,
  type ExportContext,
} from '@/features/record-export';
import { api, send } from '@/shared/api';
import {
  conflictQuery,
  type ConflictFilter,
  type ControlConflict,
} from '../model/control-conflicts';

export type ConflictPage = {
  readonly items: readonly ControlConflict[];
  /** 下一頁（較舊）的游標；沒有更舊的紀錄時為 null */
  readonly next: string | null;
};

/** 控制衝突，新的在前；只列出可查看設備的紀錄。 */
export async function loadConflicts(filter: ConflictFilter, before?: string) {
  return (await send(
    api.GET('/api/control-conflicts', {
      params: { query: conflictQuery(filter, before) },
    }),
  )) as unknown as ConflictPage;
}

/** 匯出用：依目前條件讀到最舊的一筆，只含按下匯出前的紀錄。 */
export async function loadAllConflicts(
  filter: ConflictFilter,
  { at, signal, onProgress }: ExportContext,
) {
  const query = conflictQuery(filter);
  const range = exportRange(at, query.from, query.to);
  if (range.empty) return [];
  return collectRecords<ControlConflict, string>({
    load: async (before) =>
      (await send(
        api.GET('/api/control-conflicts', {
          params: {
            query: {
              ...query,
              to: range.to,
              limit: 200,
              ...(before && { before }),
            },
          },
          signal,
        }),
      )) as unknown as ConflictPage,
    key: (item) => item.id,
    signal,
    onProgress,
  });
}
