import {
  keepPreviousData,
  useInfiniteQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { pauseWhenPaged, showLatestPage } from '@/shared/api';

/**
 * 新的在前、可接續載入更早的紀錄清單；定期更新，翻到更早的紀錄後暫停。
 * `load` 的 `before` 是上一批回傳的接續位置。
 */
export function useRecordPages<T>(
  queryKey: QueryKey,
  load: (before?: string) => Promise<{
    readonly items: readonly T[];
    readonly next?: string | null;
  }>,
) {
  const client = useQueryClient();
  const list = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => load(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.next ?? undefined,
    placeholderData: keepPreviousData,
    ...pauseWhenPaged(15_000),
  });
  return {
    list,
    shown: list.data?.pages.flatMap(({ items }) => items) ?? [],
    paused: (list.data?.pages.length ?? 0) > 1,
    resume: () => void showLatestPage(client, queryKey),
  };
}
