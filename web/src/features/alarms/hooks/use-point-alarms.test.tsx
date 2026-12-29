// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { serveAlarms, type ServedAlarm } from '@/shared/test';
import { AlarmStateNotice } from '../components/AlarmStateNotice';
import { usePointAlarms } from './use-point-alarms';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const alarm = (id: string, point: string): ServedAlarm => ({
  id,
  level: '一般',
  subsystemId: 'hvac',
  raisedAt: '2026-12-24T01:00:00Z',
  recoveredAt: null,
  acknowledgedAt: null,
  acknowledgedBy: null,
  triggeredPointIds: [point],
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
  >
    <AlarmStateNotice />
    {children}
  </QueryClientProvider>
);

it('只讀取畫面上點位尚未復歸的警報，點位多時分次讀取', async () => {
  const server = serveAlarms([
    alarm('a1', 'p149'),
    ...Array.from({ length: 300 }, (_, index) =>
      alarm(`other${index}`, `elsewhere${index}`),
    ),
  ]);
  vi.stubGlobal('fetch', vi.fn(server.fetch));
  const pointIds = Array.from({ length: 150 }, (_, index) => `p${index}`);
  const { result } = renderHook(() => usePointAlarms(pointIds), { wrapper });
  await waitFor(() =>
    expect([...result.current.byPoint.keys()]).toEqual(['p149']),
  );
  const reads = server.requests.filter(({ url }) =>
    url.includes('/api/alarms'),
  );
  expect(
    reads.map(({ url }) => new URL(url).searchParams.getAll('pointId').length),
  ).toEqual([100, 50]);
  expect(reads.every(({ url }) => url.includes('recovered=false'))).toBe(true);
});

it('沒有點位時不查詢', () => {
  const server = serveAlarms([]);
  vi.stubGlobal('fetch', vi.fn(server.fetch));
  renderHook(() => usePointAlarms([]), { wrapper });
  expect(server.paths().join()).not.toContain('/api/alarms');
});

it('點位警報讀取失敗時提示圖面標示可能不是最新的', async () => {
  const server = serveAlarms([]);
  vi.stubGlobal(
    'fetch',
    vi.fn((request: Request) =>
      request.url.includes('/api/alarms')
        ? Promise.resolve(new Response(null, { status: 500 }))
        : server.fetch(request),
    ),
  );
  renderHook(() => usePointAlarms(['p1']), { wrapper });
  expect((await screen.findByRole('alert')).textContent).toContain(
    '無法讀取警報狀態',
  );
});
