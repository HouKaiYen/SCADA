// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';

// 不連線到即時推送伺服器
vi.mock('@/shared/realtime', async (original) => {
  const actual = await original<typeof import('@/shared/realtime')>();
  const hub = {
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
    invoke: () => Promise.resolve(),
    on: () => undefined,
    off: () => undefined,
    onreconnecting: () => undefined,
    onreconnected: () => undefined,
    onclose: () => undefined,
  };
  return {
    ...actual,
    createRealtimeConnection: () => new actual.RealtimeConnection(hub),
  };
});

// jsdom 沒有版面量測
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  },
);

let signedIn = true;
const server = setupServer(
  http.get('*/api/sessions/current', () =>
    signedIn
      ? HttpResponse.json({
          username: 'op',
          control: false,
          import: false,
          expiresInSeconds: 3600,
        })
      : new HttpResponse(null, { status: 401 }),
  ),
  http.get('*/api/capabilities', () =>
    signedIn
      ? HttpResponse.json({ roleId: 'operator', subsystems: [] })
      : new HttpResponse(null, { status: 401 }),
  ),
  http.all('*', () => new HttpResponse(null, { status: 404 })),
);
// 第一次載入整個應用程式的轉譯較久
vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => server.listen());
afterEach(cleanup);
afterAll(() => server.close());

async function open(path: string) {
  window.history.replaceState(null, '', path);
  vi.resetModules();
  const { App } = await import('./App');
  render(<App />);
}

it('沒有工程區權限時說明並提供返回監控總覽', async () => {
  signedIn = true;
  await open('/engineering');

  expect(
    await screen.findByRole('link', { name: '返回監控總覽' }),
  ).toBeTruthy();
  expect(screen.getByRole('heading', { name: '無工程區權限' })).toBeTruthy();
  expect(screen.getByText(/op（/)).toBeTruthy();
});

it('未登入時導向登入頁', async () => {
  signedIn = false;
  await open('/monitoring');

  await waitFor(() => expect(window.location.pathname).toBe('/login'));
  expect(window.location.search).toContain('redirect=');
});

it('仍使用初始密碼的頁面可稍後再說回到預設頁', async () => {
  signedIn = true;
  await open('/change-password');

  fireEvent.click(await screen.findByRole('button', { name: /稍後再換|取消/ }));
  await waitFor(() => expect(window.location.pathname).toBe('/monitoring'));
});
