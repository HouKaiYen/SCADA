// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  configure,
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
import { answerConfirm, serveAlarms, type ServedAlarm } from '@/shared/test';
import { AlarmMonitor } from './AlarmMonitor';
import { LiveAlarms } from './LiveAlarms';

// 列出數百則警報；整套測試平行執行、電腦忙碌時需要較長的等待
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 15_000 });

vi.mock('@/features/equipment', async (original) => ({
  ...(await original<object>()),
  siteInfo: () => ({
    enabledSubsystems: [
      { id: 'hvac', name: '空調' },
      { id: 'fire', name: '消防' },
    ],
  }),
}));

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

const alarms = (count: number, changes: Partial<ServedAlarm> = {}) =>
  Array.from({ length: count }, (_, index): ServedAlarm => {
    const id = `${changes.level ?? entry.level}-${changes.subsystemId ?? 'hvac'}-${String(index).padStart(3, '0')}`;
    return { ...entry, id, alarmText: id, ...changes } as ServedAlarm;
  });

function view(rows: ServedAlarm[], canControl = true) {
  const server = serveAlarms(rows);
  vi.stubGlobal('fetch', vi.fn(server.fetch));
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
    canControl,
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
    ...server,
    emit: (event: string) => act(() => handlers.get(event)?.()),
  };
}

it('沒有警報時顯示空狀態，不放示範資料', async () => {
  view([]);
  expect(await screen.findByText('目前沒有警報。')).toBeTruthy();
});

it('清單有變動時重新讀取，確認以 PUT 送出', async () => {
  const rows: ServedAlarm[] = [];
  const { requests, emit } = view(rows);
  await screen.findByText('目前沒有警報。');

  rows.push({ ...entry });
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

const listed = () =>
  [...document.querySelectorAll('.alarm-lines li strong')].map(
    (item) => item.textContent,
  );

it('很多則時向伺服器分批讀取，期間有警報離開清單也不漏列', async () => {
  const rows = alarms(250, { recoveredAt: '2026-12-24T02:00:00Z' });
  const { paths } = view(rows);
  const next = await screen.findByText('再顯示 100 則（還有 150 則）');
  expect(listed()).toHaveLength(100);
  expect(screen.getByText('共 250 則')).toBeTruthy();

  // 前 10 則由他人確認後離開清單
  for (const row of rows.slice(0, 10)) row.acknowledgedAt = 'now';
  fireEvent.click(next);
  await waitFor(() => expect(listed()).toHaveLength(200));
  expect(listed()).toContain('一般-hvac-100');
  expect(paths()).toContain('GET /api/alarms?state=active&after=一般-hvac-099');
});

it('依等級與子系統篩選，則數為符合條件的全部則數', async () => {
  view([
    ...alarms(296),
    ...alarms(4, { level: '重大' }),
    ...alarms(1, { level: '重大', subsystemId: 'fire' }),
  ]);
  await screen.findByText('共 301 則');
  fireEvent.change(screen.getByLabelText('等級'), {
    target: { value: '重大' },
  });
  expect(await screen.findByText('共 5 則')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('子系統'), {
    target: { value: 'fire' },
  });
  expect(await screen.findByText('共 1 則')).toBeTruthy();
  expect(listed()).toEqual(['重大-fire-000']);

  fireEvent.change(screen.getByLabelText('等級'), {
    target: { value: '提示' },
  });
  expect(await screen.findByText('沒有符合條件的警報。')).toBeTruthy();
  expect(screen.queryByText('目前沒有警報。')).toBeNull();
});

it('全部確認只確認篩選範圍，包含尚未載入的警報，並提示則數', async () => {
  const rows = [...alarms(250), ...alarms(3, { level: '重大' })];
  view(rows);
  await screen.findByText('共 253 則');
  fireEvent.change(screen.getByLabelText('等級'), {
    target: { value: '一般' },
  });
  await screen.findByText('共 250 則');
  fireEvent.click(screen.getByRole('button', { name: '全部確認' }));
  expect(await answerConfirm(true)).toContain('一般 250 則');
  expect(await screen.findByText('已確認 250 則警報')).toBeTruthy();
  expect(rows.filter((item) => !item.acknowledgedAt)).toHaveLength(3);
  // 仍在觸發的警報留在清單
  expect(screen.getByText('共 250 則')).toBeTruthy();
});

it('確認視窗開啟後才發生的警報不會被確認', async () => {
  const rows = alarms(20);
  view(rows);
  await screen.findByText('共 20 則');
  fireEvent.click(screen.getByRole('button', { name: '全部確認' }));
  await screen.findByRole('alertdialog');
  rows.push(...alarms(1, { level: '重大', raisedAt: '2026-12-24T03:00:00Z' }));
  await answerConfirm(true);
  expect(await screen.findByText('已確認 20 則警報')).toBeTruthy();
  expect(rows.at(-1)!.acknowledgedAt).toBeNull();
});

it('在確認視窗按取消時不確認任何警報', async () => {
  const rows = alarms(2);
  const { requests } = view(rows);
  await screen.findByText('共 2 則');
  fireEvent.click(screen.getByRole('button', { name: '全部確認' }));
  await answerConfirm(false);
  expect(requests.every(({ method }) => method === 'GET')).toBe(true);
});

it('沒有未確認警報時停用全部確認並說明原因', async () => {
  view(alarms(2, { acknowledgedAt: '2026-12-24T02:00:00Z' }));
  await screen.findByText('共 2 則');
  const button = screen.getByRole('button', { name: '全部確認' });
  expect((button as HTMLButtonElement).disabled).toBe(true);
  expect(button.title).toBe('沒有未確認的警報');
});

it('沒有控制權限時不提供全部確認', async () => {
  view(alarms(2), false);
  await screen.findByText('共 2 則');
  expect(screen.queryByRole('button', { name: '全部確認' })).toBeNull();
});
