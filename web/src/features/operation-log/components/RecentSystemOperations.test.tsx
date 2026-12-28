// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { createQueryClient } from '@/shared/api';
import { RecentSystemOperations } from './RecentSystemOperations';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

const entry = (
  id: string,
  operation: string,
  actor: string,
  targetName: string | null = null,
) => ({
  id,
  occurredAt: '2026-12-23T09:00:00Z',
  actor,
  operation,
  target: null,
  targetName,
  outcome: '200',
});

function open(entries: object[]) {
  let query = '';
  server.use(
    http.get(
      new URL('/api/audit', window.location.href).href,
      ({ request }) => {
        query = new URL(request.url).search;
        return HttpResponse.json(entries);
      },
    ),
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RecentSystemOperations />
    </QueryClientProvider>,
  );
  return () => query;
}

it('列出最近 10 筆，區分開啟與關閉自動啟動並顯示操作者', async () => {
  const query = open([
    entry('3', 'startup-setting.update', 'admin', '開機自動啟動（關閉）'),
    entry('2', 'startup-setting.update', 'admin', '開機自動啟動（開啟）'),
    entry('1', 'server.stop', '主機'),
  ]);
  const rows = await screen.findAllByRole('listitem');
  expect(rows.map((row) => row.textContent)).toEqual([
    expect.stringMatching(/開機自動啟動（關閉）.*admin$/),
    expect.stringMatching(/開機自動啟動（開啟）.*admin$/),
    expect.stringMatching(/停止 SCADA.*主機$/),
  ]);
  expect(query()).toContain('category=system');
  expect(query()).toContain('limit=10');
});

it('沒有紀錄時說明', async () => {
  open([]);
  expect(await screen.findByText('尚無紀錄。')).toBeTruthy();
});
