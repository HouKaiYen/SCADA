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
