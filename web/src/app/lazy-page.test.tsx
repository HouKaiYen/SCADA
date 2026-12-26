// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { reloadIfUpdated } from './app-update';
import { lazyPage } from './lazy-page';

vi.mock('./app-update', () => ({ reloadIfUpdated: vi.fn() }));
afterEach(cleanup);

const open = (Page: ReturnType<typeof lazyPage<object>>) =>
  render(
    <Suspense fallback={<p>載入中</p>}>
      <Page />
    </Suspense>,
  );

it('先顯示載入中，下載完成後顯示頁面', async () => {
  open(lazyPage(async () => () => <h2>能源管理</h2>));

  expect(screen.getByText('載入中')).toBeTruthy();
  expect(await screen.findByRole('heading', { name: '能源管理' })).toBeTruthy();
});

it('下載失敗且版本沒有改變時說明原因並提供重新讀取', async () => {
  vi.mocked(reloadIfUpdated).mockResolvedValue(false);
  open(lazyPage(() => Promise.reject(new Error('404'))));

  expect(await screen.findByText('無法讀取這個頁面')).toBeTruthy();
  expect(screen.getByRole('button', { name: '重新讀取' })).toBeTruthy();
});

it('因更版而重新載入時維持載入中，不閃過錯誤訊息', async () => {
  vi.mocked(reloadIfUpdated).mockResolvedValue(true);
  open(lazyPage(() => Promise.reject(new Error('404'))));

  await vi.waitFor(() => expect(reloadIfUpdated).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.getByText('載入中')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});
