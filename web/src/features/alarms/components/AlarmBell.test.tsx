// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { AlarmBell } from './AlarmBell';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const alarm = (id: string, changes: object = {}) => ({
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

function open(response: () => Response, viewable: string[] | null = null) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(response())),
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
}
const target = (name: RegExp) =>
  // 測試環境不會真的彈出，清單視為隱藏
  screen.getByRole('link', { name, hidden: true }).getAttribute('href');

it('顯示則數與尚未確認的則數', async () => {
  open(() =>
    Response.json([
      alarm('a1'),
      alarm('a2'),
      alarm('a3', { acknowledgedAt: '2026-12-24T02:00:00Z' }),
    ]),
  );
  const bell = await screen.findByRole('button', {
    name: '即時警報 3 則，2 則尚未確認',
  });
  expect(bell.textContent).toBe('3');
});

it('點選一則跳到它的圖控；沒有位置或沒有權限時到即時警報頁', async () => {
  open(
    () =>
      Response.json([
        alarm('a1'),
        alarm('a2', { href: null }),
        alarm('a3', { subsystemId: 'fire' }),
      ]),
    ['hvac'],
  );
  await screen.findByRole('button', { name: /3 則/ });
  expect(target(/警報 a1/)).toBe(
    '/monitoring/subsystems/hvac?page=p3&from=alarm',
  );
  expect(target(/警報 a2/)).toBe('/monitoring/alarms');
  expect(target(/警報 a3/)).toBe('/monitoring/alarms');
});

it('沒有警報時說明目前沒有警報', async () => {
  open(() => Response.json([]));
  expect(
    await screen.findByRole('button', { name: '目前沒有即時警報' }),
  ).toBeTruthy();
  expect(screen.getByText('目前沒有警報。')).toBeTruthy();
});

it('讀取失敗時不顯示成沒有警報', async () => {
  open(() => Response.json({}, { status: 500 }));
  const bell = await screen.findByRole('button', {
    name: '即時警報無法讀取',
  });
  expect(bell.textContent).toBe('?');
  expect(screen.queryByText('目前沒有警報。')).toBeNull();
});

it('警報很多時先列 100 則，其餘按下才加，則數仍是全部', async () => {
  const many = Array.from({ length: 250 }, (_, index) => alarm(`${index}`));
  open(() => Response.json(many));
  expect(
    await screen.findByRole('button', {
      name: '即時警報 250 則，250 則尚未確認',
    }),
  ).toBeTruthy();
  const count = () => document.querySelectorAll('.alarm-bell__popup li').length;
  expect(count()).toBe(100);
  fireEvent.click(screen.getByText('再顯示 100 則（還有 150 則）'));
  fireEvent.click(screen.getByText('再顯示 50 則（還有 50 則）'));
  expect(count()).toBe(250);
  expect(screen.queryByText(/再顯示/)).toBeNull();
});
