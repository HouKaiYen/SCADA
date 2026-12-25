// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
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
  vi.unstubAllGlobals();
});

/** 以假的伺服器與即時連線呈現總覽，回傳推送事件的處理器。 */
function renderOverview(fetch: (request: Request) => Promise<Response>) {
  vi.stubGlobal('fetch', fetch);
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
          <Overview />
        </RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return handlers;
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
  vi.stubGlobal('fetch', async () => Response.json([]));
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
