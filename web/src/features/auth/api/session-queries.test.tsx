// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createQueryClient } from '@/shared/api';
import { useLiveSession } from './session-queries';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});
afterAll(() => server.close());

const at = (path: string) => new URL(path, window.location.href).href;
const answering = (name: () => string | null) => [
  http.get(at('/api/sessions/current'), () => {
    const username = name();
    return username === null
      ? HttpResponse.error()
      : HttpResponse.json({ username });
  }),
  http.get(at('/api/capabilities'), () =>
    HttpResponse.json({ roleId: 'operator' }),
  ),
];
const start = (realtimeDown: boolean) => {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  return renderHook(({ down }) => useLiveSession(down), {
    initialProps: { down: realtimeDown },
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

describe('伺服器重新啟動或斷線', () => {
  it('第一次就連不上時持續重試，恢復後自行載入', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let username: string | null = null;
    server.use(...answering(() => username));
    const { result } = start(false);
    await vi.waitFor(() => expect(result.current.isError).toBe(true));

    username = 'operator';
    await vi.advanceTimersByTimeAsync(10_000);

    await vi.waitFor(() =>
      expect(result.current.data?.username).toBe('operator'),
    );
  });

  it('即時連線中斷期間重讀失敗時保留原本的身分', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let username: string | null = 'operator';
    server.use(...answering(() => username));
    const { result, rerender } = start(false);
    await vi.waitFor(() => expect(result.current.data).toBeTruthy());
    // react-query 只在讀過的欄位改變時重新繪製
    expect(result.current.isError).toBe(false);

    username = null;
    rerender({ down: true });
    await vi.advanceTimersByTimeAsync(10_000);

    await vi.waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data?.username).toBe('operator');
  });
});
