import type {
  InfiniteData,
  Query,
  QueryClient,
  QueryKey,
} from '@tanstack/react-query';

type Pages = InfiniteData<unknown> | undefined;

/** 已載入第二頁以上。自動更新會依序重抓每一頁，載入越多越慢，因此只在第一頁時更新。 */
export const hasEarlierPages = (query: Pick<Query, 'state'>) =>
  ((query.state.data as Pages)?.pages?.length ?? 0) > 1;

/** 分頁清單的更新方式：只有第一頁時定期更新，載入較早的資料後暫停。 */
export const pauseWhenPaged = (intervalMs?: number) => ({
  refetchInterval: (query: Pick<Query, 'state'>) =>
    hasEarlierPages(query) ? false : (intervalMs ?? false),
  refetchOnWindowFocus: (query: Pick<Query, 'state'>) =>
    !hasEarlierPages(query),
  refetchOnReconnect: (query: Pick<Query, 'state'>) => !hasEarlierPages(query),
});

/** 收起較早的頁面並重讀第一頁，恢復自動更新。 */
export function showLatestPage(client: QueryClient, queryKey: QueryKey) {
  client.setQueryData<InfiniteData<unknown>>(
    queryKey,
    (data) =>
      data && {
        pages: data.pages.slice(0, 1),
        pageParams: data.pageParams.slice(0, 1),
      },
  );
  return client.invalidateQueries({ queryKey, exact: true });
}
