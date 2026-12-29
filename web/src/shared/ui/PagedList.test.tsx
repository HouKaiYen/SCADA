// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ListedCount, LoadEarlierButton } from './PagedList';

afterEach(cleanup);

it('還有更早的資料時說明已列出的筆數，按鈕接續讀取', () => {
  const fetchNextPage = vi.fn();
  render(
    <>
      <ListedCount count={5} hasMore className="count" />
      <LoadEarlierButton
        list={{ hasNextPage: true, isFetchingNextPage: false, fetchNextPage }}
      />
    </>,
  );
  expect(screen.getByText('已列出 5 筆，還有更早的紀錄')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '載入更早的紀錄' }));
  expect(fetchNextPage).toHaveBeenCalledOnce();
});

it('全部列完時顯示總筆數，不顯示按鈕', () => {
  render(
    <>
      <ListedCount count={2} hasMore={false} className="count" />
      <LoadEarlierButton
        list={{
          hasNextPage: false,
          isFetchingNextPage: false,
          fetchNextPage: vi.fn(),
        }}
      />
    </>,
  );
  expect(screen.getByText('共 2 筆')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});
