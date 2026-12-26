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
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { sessionQuery } from '@/features/auth';
import {
  RealtimeConnection,
  RealtimeProvider,
  type HubLike,
} from '@/shared/realtime';
import { AlarmMonitor } from './AlarmMonitor';
import { LiveAlarms } from './LiveAlarms';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const entry = {
  id: 'a1',
  name: '送風溫度偏高',
  category: 'hvac',
  level: '一般',
  alarmText: '空調箱送風溫度偏高',
  subsystemId: 'hvac',
  subsystemName: '空調',
  pageName: '3F',
  equipmentName: 'AHU-01',
  raisedAt: '2026-12-24T01:00:00Z',
  recoveredAt: null,
  acknowledgedAt: null,
  acknowledgedBy: null,
  href: '/monitoring/subsystems/hvac?page=p3',
};

function view(rows: () => readonly object[]) {
  const requests: Request[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((request: Request) => {
      requests.push(request);
      return Promise.resolve(Response.json(rows()));
    }),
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
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, {
    username: 'op',
    roleId: 'operator',
    roleLabel: '操作員',
    canControl: true,
    canEngineer: false,
    viewOnly: false,
    expiresInSeconds: 0,
    manageRoles: false,
    viewableSubsystems: null,
    passwordChangeRecommended: false,
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RealtimeProvider connection={new RealtimeConnection(hub)}>
          <AlarmMonitor />
          <LiveAlarms view="live" />
        </RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return {
    requests,
    emit: (event: string) => act(() => handlers.get(event)?.()),
  };
}

it('沒有警報時顯示空狀態，不放示範資料', async () => {
  view(() => []);
  expect(await screen.findByText('目前沒有警報。')).toBeTruthy();
});

it('清單有變動時重新讀取，確認以 PUT 送出', async () => {
  let rows: object[] = [];
  const { requests, emit } = view(() => rows);
  await screen.findByText('目前沒有警報。');

  rows = [entry];
  emit('AlarmsChanged');
  expect(await screen.findByText('空調箱送風溫度偏高')).toBeTruthy();
  expect(screen.getByRole('link', { name: '跳到圖控' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '確認' }));
  await waitFor(() =>
    expect(
      requests.some(
        (request) =>
          request.method === 'PUT' &&
          request.url.endsWith('/api/alarms/a1/acknowledgement'),
      ),
    ).toBe(true),
  );
});

it('即時警報頁很多則時分批顯示，不漏列', async () => {
  view(() =>
    Array.from({ length: 120 }, (_, index) => ({
      ...entry,
      id: `m${index}`,
      alarmText: `警報 ${index}`,
    })),
  );
  expect(await screen.findByText('警報 0')).toBeTruthy();
  expect(screen.queryByText('警報 119')).toBeNull();
  fireEvent.click(screen.getByText('再顯示 20 則（還有 20 則）'));
  expect(screen.getByText('警報 119')).toBeTruthy();
});
