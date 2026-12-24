// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { applySubsystemSettings } from '@/features/subsystems';
import {
  RealtimeConnection,
  RealtimeProvider,
  type HubLike,
} from '@/shared/realtime';
import { PreviewOverview } from './PreviewOverview';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('子系統卡片依伺服器快照與 OverviewChanged 顯示狀態，沒有示範警報', async () => {
  const lighting = {
    id: 'lighting',
    unacknowledged: 0,
    activeAlarms: 1,
    offlineEquipment: 2,
    state: 'abnormal',
  };
  vi.stubGlobal(
    'fetch',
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
          <PreviewOverview />
        </RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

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
