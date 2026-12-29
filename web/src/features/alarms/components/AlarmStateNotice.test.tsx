// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AlarmStateNotice } from './AlarmStateNotice';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('讀不到伺服器的警報狀態時提示圖面標示可能不是最新的', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(null, { status: 500 }))),
  );
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AlarmStateNotice />
    </QueryClientProvider>,
  );
  expect((await screen.findByRole('alert')).textContent).toContain(
    '無法讀取警報狀態',
  );
});
