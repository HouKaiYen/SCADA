import type { ReactNode } from 'react';

/** 分批讀取清單的筆數說明；`children` 接在後面。 */
export function ListedCount({
  count,
  hasMore,
  noun = '紀錄',
  empty,
  className,
  children,
}: {
  count: number;
  hasMore: boolean;
  noun?: string;
  /** 沒有任何資料時改顯示的文字 */
  empty?: string;
  className: string;
  children?: ReactNode;
}) {
  return (
    <p className={className} aria-live="polite">
      {count === 0 && empty
        ? empty
        : hasMore
          ? `已列出 ${count} 筆，還有更早的${noun}`
          : `共 ${count} 筆`}
      {children}
    </p>
  );
}

/** 接續讀取更早的資料；沒有更早的就不顯示。 */
export function LoadEarlierButton({
  list,
  label = '載入更早的紀錄',
  busyLabel,
}: {
  list: {
    readonly hasNextPage: boolean;
    readonly isFetchingNextPage: boolean;
    readonly fetchNextPage: () => unknown;
  };
  label?: string;
  /** 讀取中改顯示的文字；未指定時維持原文字 */
  busyLabel?: string;
}) {
  if (!list.hasNextPage) return null;
  return (
    <button
      type="button"
      disabled={list.isFetchingNextPage}
      onClick={() => void list.fetchNextPage()}
    >
      {list.isFetchingNextPage && busyLabel ? busyLabel : label}
    </button>
  );
}
