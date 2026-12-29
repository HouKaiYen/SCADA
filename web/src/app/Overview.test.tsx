// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { alarmServer, serveAlarms } from '@/shared/test';
import { afterEach, expect, it, vi } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { applySubsystemSettings } from '@/features/subsystems';
import {
  RealtimeConnection,
  RealtimeProvider,
  type HubLike,
} from '@/shared/realtime';
import { Overview } from './Overview';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 以假的伺服器與即時連線呈現總覽，回傳推送事件的處理器。 */
function renderOverview(fetch: (request: Request) => Promise<Response>) {
  const alarms = alarmServer([]);
  vi.stubGlobal(
    'fetch',
    async (request: Request) =>
      (await alarms(request)) ?? (await fetch(request)),
  );
  applySubsystemSettings({ enabled: { lighting: true }, order: [] });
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
  const connection = new RealtimeConnection(hub);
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
        <RealtimeProvider connection={connection}>
          <Overview />
        </RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return Object.assign(handlers, { connection });
}

it('推送的需量或階段改變時重新讀取需量卸載狀態', async () => {
  const fetch = vi.fn((request: Request) =>
    Promise.resolve(
      Response.json(
        request.url.includes('/overview/snapshot')
          ? { subsystems: [], loadShedding: { demandKw: 440, stage: 0 } }
          : [],
      ),
    ),
  );
  const handlers = renderOverview(fetch);
  const reads = () =>
    fetch.mock.calls.filter(([request]) =>
      request.url.includes('/demand-shedding/state'),
    ).length;
  await waitFor(() => expect(reads()).toBeGreaterThan(0));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
  const before = reads();

  await act(async () =>
    handlers.get('OverviewChanged')?.({
      subsystems: [],
      loadShedding: { demandKw: 470, stage: 1 },
    }),
  );

  await waitFor(() => expect(reads()).toBeGreaterThan(before));
});

it('連線期間直接顯示推送的需量，不重抓狀態；階段改變或斷線才重新讀取', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const settings = {
    revision: 1,
    enabled: true,
    contractKw: 500,
    thresholdKw: 450,
    restoreBelowKw: 400,
    stages: [],
  };
  let demandKw = 440;
  const body = (url: string) => {
    if (url.includes('/overview/snapshot'))
      return { subsystems: [], loadShedding: { demandKw: 440, stage: 0 } };
    if (url.includes('/demand-shedding/settings')) return settings;
    if (url.includes('/demand-shedding/state'))
      return { enabled: true, demandKw, stages: [], events: [] };
    return [];
  };
  const fetch = vi.fn((request: Request) =>
    Promise.resolve(Response.json(body(request.url))),
  );
  const handlers = renderOverview(fetch);
  await act(() => handlers.connection.start());
  const reads = () =>
    fetch.mock.calls.filter(([request]) =>
      request.url.includes('/demand-shedding/state'),
    ).length;
  const push = (kilowatts: number | null, stage: number) =>
    act(async () =>
      handlers.get('OverviewChanged')?.({
        subsystems: [],
        loadShedding: { demandKw: kilowatts, stage },
      }),
    );
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const card = within(await screen.findByLabelText('需量卸載'));
  await card.findByText('440');
  await pass(100);
  const before = reads();

  for (let i = 1; i <= 9; i++) {
    await push(440 + i / 10, 0);
    await pass(1000);
  }
  expect(card.getByText('440.9')).toBeTruthy();
  await push(null, 0);
  expect(await card.findByText('讀不到需量')).toBeTruthy();
  await pass(10_000);
  expect(reads()).toBe(before);

  await push(470, 1);
  await pass(100);
  expect(reads()).toBe(before + 1);
  expect(card.getByText('470')).toBeTruthy();

  // 斷線時沒有推送，改回定期讀取
  demandKw = 430;
  await act(() => handlers.connection.stop());
  expect(await card.findByText('430')).toBeTruthy();
  const offline = reads();
  await pass(20_000);
  expect(reads()).toBeGreaterThan(offline);
});

it('子系統卡片依伺服器快照與 OverviewChanged 顯示狀態，沒有示範警報', async () => {
  const lighting = {
    id: 'lighting',
    unacknowledged: 0,
    activeAlarms: 1,
    offlineEquipment: 2,
    unreadEquipment: 0,
    state: 'abnormal',
  };
  const fetch = vi.fn((request: Request) =>
    Promise.resolve(
      Response.json(
        request.url.includes('/overview/snapshot')
          ? { subsystems: [lighting], loadShedding: null }
          : [],
      ),
    ),
  );
  const handlers = renderOverview(fetch);

  expect(await screen.findByText('離線設備 2')).toBeTruthy();
  expect(screen.getByText('警報 1')).toBeTruthy();
  expect(await screen.findByText('目前沒有警報。')).toBeTruthy();

  await act(async () =>
    handlers.get('OverviewChanged')?.({
      subsystems: [
        {
          ...lighting,
          activeAlarms: 0,
          offlineEquipment: 0,
          state: 'normal',
        },
      ],
    }),
  );
  expect(await screen.findByText('正常')).toBeTruthy();
  expect(screen.queryByText('離線設備 2')).toBeNull();
});

it.each([
  ['unknown', 1, '狀態不明', '尚未讀到的設備 1'],
  ['unmonitored', 0, '沒有監看中的點位', undefined],
])('狀態為 %s 時不顯示正常', async (state, unreadEquipment, text, detail) => {
  const lighting = {
    id: 'lighting',
    unacknowledged: 0,
    activeAlarms: 0,
    offlineEquipment: 0,
    unreadEquipment,
    state,
  };
  renderOverview(
    vi.fn((request: Request) =>
      Promise.resolve(
        Response.json(
          request.url.includes('/overview/snapshot')
            ? { subsystems: [lighting], loadShedding: null }
            : [],
        ),
      ),
    ),
  );
  expect(await screen.findByText(text)).toBeTruthy();
  expect(screen.queryByText('正常')).toBeNull();
  if (detail) expect(screen.getByText(detail)).toBeTruthy();
});

it('訪客的總覽只有開放的子系統，沒有通訊狀態、卸載狀態與連動', () => {
  vi.stubGlobal('fetch', serveAlarms([]).fetch);
  applySubsystemSettings({
    enabled: { lighting: true, ventilation: true },
    order: [],
  });
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, {
    username: '訪客',
    roleId: null,
    roleLabel: '免登入查看',
    canControl: false,
    canEngineer: false,
    viewOnly: false,
    expiresInSeconds: 0,
    manageRoles: false,
    viewableSubsystems: ['ventilation'],
    passwordChangeRecommended: false,
    visitor: true,
  });
  const { container } = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Overview />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const links = [...container.querySelectorAll('a')].map((link) =>
    link.getAttribute('href'),
  );
  expect(links).toContain('/monitoring/subsystems/ventilation');
  expect(links).not.toContain('/monitoring/subsystems/lighting');
  expect(links).not.toContain('/monitoring/communication');
  expect(screen.queryByText('排程與連動')).toBeNull();
  expect(screen.queryByText(/卸載/)).toBeNull();
});
