// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { createQueryClient } from '@/shared/api';
import { RunStatusNotice } from './RunStatusNotice';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

const open = (status: object) => {
  server.use(
    http.get(new URL('/api/run-status', window.location.href).href, () =>
      HttpResponse.json({
        running: true,
        trialSeconds: null,
        graceSeconds: null,
        expiresOn: null,
        ...status,
      }),
    ),
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RunStatusNotice />
    </QueryClientProvider>,
  );
};

it('試用中以一般提示顯示剩餘時間', async () => {
  open({ trialSeconds: 7200 });
  expect((await screen.findByRole('status')).textContent).toBe(
    '試用中，剩餘 2 小時 0 分',
  );
});

it('隨身碟移除時以警示顯示', async () => {
  open({ graceSeconds: 3600 });
  expect((await screen.findByRole('alert')).textContent).toContain(
    '授權隨身碟已移除',
  );
});
