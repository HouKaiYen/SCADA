// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  RealtimeConnection,
  RealtimeProvider,
  type HubLike,
} from '@/shared/realtime';
import { sessionQuery } from '@/features/auth';
import { serveAlarms, type ServedAlarm } from '@/shared/test';
import { AutoJumpSwitch } from './AutoJumpSwitch';

function Location() {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
}

beforeEach(() => localStorage.setItem('scada-preview-auto-jump', 'true'));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it.each([
  [true, '/monitoring/subsystems/hvac?page=p3&from=alarm'],
  [false, '/monitoring'],
])('警報事件依是否在監控總覽（%s）切換畫面', (onOverview, expected) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(Response.json([]))),
  );
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const hub: HubLike = {
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
    invoke: () => Promise.resolve(),
    on: (event, handler) => void handlers.set(event, handler),
    off: (event) => void handlers.delete(event),
    onreconnecting: () => undefined,
    onreconnected: () => undefined,
    onclose: () => undefined,
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/monitoring']}>
        <RealtimeProvider connection={new RealtimeConnection(hub)}>
          <AutoJumpSwitch onOverview={onOverview} />
          <Location />
        </RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  act(() =>
    handlers.get('AlarmEvent')?.({
      id: 'a1',
      change: 'raised',
      level: '重大',
      href: '/monitoring/subsystems/hvac?page=p3',
    }),
  );

  expect(screen.getByRole('status').textContent).toBe(expected);
});

it('提示文字說明打開時先跳到等級最高、同等級最新的未確認警報', () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <AutoJumpSwitch onOverview={false} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(screen.getByRole('switch').getAttribute('title')).toContain(
    '等級最高、同等級中最新的一則未確認警報',
  );
});

it('打開時只查可自動切換的等級，跳到其中最新的一則未確認警報', async () => {
  localStorage.setItem('scada-preview-auto-jump', 'false');
  const alarm = (id: string, changes: object = {}) =>
    ({
      id,
      name: id,
      category: 'hvac',
      level: '重大',
      subsystemId: 'hvac',
      raisedAt: '2026-12-24T01:00:00Z',
      recoveredAt: null,
      acknowledgedAt: null,
      acknowledgedBy: null,
      href: `/monitoring/subsystems/hvac?page=${id}`,
      ...changes,
    }) as ServedAlarm;
  const server = serveAlarms([
    ...Array.from({ length: 150 }, (_, index) => alarm(`old${index}`)),
    alarm('latest', { raisedAt: '2026-12-24T02:00:00Z' }),
    alarm('confirmed', {
      raisedAt: '2026-12-24T03:00:00Z',
      acknowledgedAt: '2026-12-24T03:01:00Z',
    }),
    alarm('general', { level: '一般', raisedAt: '2026-12-24T04:00:00Z' }),
  ]);
  vi.stubGlobal('fetch', vi.fn(server.fetch));
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, {
    viewableSubsystems: null,
  } as never);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/monitoring']}>
        <AutoJumpSwitch onOverview />
        <Location />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('switch'));
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toBe(
      '/monitoring/subsystems/hvac?page=latest&from=alarm',
    ),
  );
  expect(server.paths().filter((path) => path.includes('/api/alarms'))).toEqual(
    ['GET /api/alarms?state=active&level=重大&acknowledged=false&order=newest'],
  );
});
