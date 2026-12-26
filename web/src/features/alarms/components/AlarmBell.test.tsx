// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { serveAlarms, type ServedAlarm } from '@/shared/test';
import { AlarmBell } from './AlarmBell';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const alarm = (
  id: string,
  changes: Partial<ServedAlarm> & { href?: null } = {},
) => ({
  id,
  name: '送風溫度偏高',
  category: 'hvac',
  level: '一般',
  alarmText: `警報 ${id}`,
  subsystemId: 'hvac',
  subsystemName: '空調',
  pageName: '3F',
  equipmentName: 'AHU-01',
  raisedAt: '2026-12-24T01:00:00Z',
  recoveredAt: null,
  acknowledgedAt: null,
  acknowledgedBy: null,
  href: '/monitoring/subsystems/hvac?page=p3',
  ...changes,
});

function open(alarms: ServedAlarm[] | Error, viewable: string[] | null = null) {
  const server = serveAlarms(alarms instanceof Error ? [] : alarms);
  vi.stubGlobal(
    'fetch',
    vi.fn((request: Request) =>
      alarms instanceof Error
        ? Promise.resolve(Response.json({}, { status: 500 }))
        : server.fetch(request),
    ),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'op',
    roleId: 'operator',
    roleLabel: '操作員',
    canControl: true,
    canEngineer: false,
    viewOnly: false,
    expiresInSeconds: 0,
    manageRoles: false,
    viewableSubsystems: viewable,
    passwordChangeRecommended: false,
  } as never);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AlarmBell />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return server;
}
/** 測試環境不會真的彈出，以瀏覽器送出的事件代表打開清單 */
const popUp = () =>
  fireEvent(
    screen.getByRole('region', { hidden: true }),
    Object.assign(new Event('toggle'), { newState: 'open' }),
  );
const target = (name: RegExp) =>
  // 測試環境不會真的彈出，清單視為隱藏
  screen.getByRole('link', { name, hidden: true }).getAttribute('href');

it('顯示則數與尚未確認的則數', async () => {
  open([
    alarm('a1'),
    alarm('a2'),
    alarm('a3', { acknowledgedAt: '2026-12-24T02:00:00Z' }),
  ]);
  const bell = await screen.findByRole('button', {
    name: '即時警報 3 則，2 則尚未確認',
  });
  expect(bell.textContent).toBe('3');
});

it('點選一則跳到它的圖控；沒有位置或沒有權限時到即時警報頁', async () => {
  open(
    [
      alarm('a1'),
      alarm('a2', { href: null }),
      alarm('a3', { subsystemId: 'fire' }),
    ],
    ['hvac'],
  );
  await screen.findByRole('button', { name: /3 則/ });
  popUp();
  await screen.findByText('警報 a1');
  expect(target(/警報 a1/)).toBe(
    '/monitoring/subsystems/hvac?page=p3&from=alarm',
  );
  expect(target(/警報 a2/)).toBe('/monitoring/alarms');
  expect(target(/警報 a3/)).toBe('/monitoring/alarms');
});

it('沒有警報時說明目前沒有警報', async () => {
  open([]);
  expect(
    await screen.findByRole('button', { name: '目前沒有即時警報' }),
  ).toBeTruthy();
  popUp();
  expect(await screen.findByText('目前沒有警報。')).toBeTruthy();
});

it('讀取失敗時不顯示成沒有警報', async () => {
  open(new Error('讀取失敗'));
  const bell = await screen.findByRole('button', {
    name: '即時警報無法讀取',
  });
  expect(bell.textContent).toBe('?');
  expect(screen.queryByText('目前沒有警報。')).toBeNull();
});

it('沒有打開清單時只讀則數；打開後分批讀取，則數仍是全部', async () => {
  const server = open(
    Array.from({ length: 250 }, (_, index) =>
      alarm(String(index).padStart(3, '0')),
    ),
  );
  expect(
    await screen.findByRole('button', {
      name: '即時警報 250 則，250 則尚未確認',
    }),
  ).toBeTruthy();
  expect(server.paths()).toEqual(['GET /api/alarm-counts']);

  popUp();
  const count = () => document.querySelectorAll('.alarm-bell__popup li').length;
  fireEvent.click(await screen.findByText('再顯示 100 則（還有 150 則）'));
  fireEvent.click(await screen.findByText('再顯示 50 則（還有 50 則）'));
  await waitFor(() => expect(count()).toBe(250));
  expect(screen.queryByText(/再顯示/)).toBeNull();
});
