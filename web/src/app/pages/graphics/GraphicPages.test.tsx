// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { equipmentQuery } from '@/features/equipment';
import { siteQuery } from '@/features/site';
import {
  RealtimeConnection,
  RealtimeProvider,
  type HubLike,
} from '@/shared/realtime';
import { GraphicPage } from './GraphicPages';

const temperature = {
  id: 'temp',
  name: '回風溫度',
  unit: '°C',
  decode: { mode: 'registers', format: 'uInt16' },
};
let boardReads = 0;
let snapshotReads = 0;
const server = setupServer(
  http.get('*/api/site/configuration', () =>
    HttpResponse.json({
      revision: 1,
      plans: [],
      pages: [{ id: 'b', name: '空調總表', planId: null, kind: 'board' }],
      subsystems: [{ id: 'hvac', enabled: true, pageIds: ['b'] }],
    }),
  ),
  http.get('*/api/equipment', () =>
    HttpResponse.json([
      { id: 'ahu', name: 'AHU', subsystemId: 'hvac', pageId: 'b', revision: 1 },
    ]),
  ),
  http.get('*/api/equipment/points', () =>
    HttpResponse.json([
      { equipmentId: 'ahu', revision: 1, points: [temperature] },
    ]),
  ),
  http.get('*/api/screens/:screen/snapshot', () => {
    snapshotReads++;
    return HttpResponse.json({
      screen: 'page:hvac:b',
      equipment: [
        { id: 'ahu', name: 'AHU', subsystemId: 'hvac', points: [temperature] },
      ],
      samples: [
        {
          pointId: 'temp',
          value: 26,
          quality: 'good',
          sampledAt: '2026-12-25T01:00:00Z',
        },
      ],
      arming: [],
    });
  }),
  http.get('*/api/subsystem-graphics/hvac/pages/b/board', () => {
    boardReads++;
    return HttpResponse.json({
      version: 1,
      sections: [
        { id: 's', title: '溫度', items: [{ kind: 'point', id: 'temp' }] },
      ],
    });
  }),
  http.get('*/api/subsystem-graphics/locks', () => HttpResponse.json([])),
  http.put('*/api/subsystem-graphics/hvac/pages/b/lock', () =>
    HttpResponse.json({}),
  ),
  http.delete(
    '*/api/subsystem-graphics/hvac/pages/b/lock',
    () => new HttpResponse(null, { status: 204 }),
  ),
  http.get('*/api/subsystem-graphics/hvac/settings', () =>
    HttpResponse.json({ revision: 0 }),
  ),
  http.get('*/api/alarm-groups', () =>
    HttpResponse.json({ revision: 0, groups: [] }),
  ),
  http.get('*/api/alarms', () => HttpResponse.json([])),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(cleanup);
afterAll(() => server.close());

it('編輯圖控時顯示目前讀值，並隨即時推送更新', async () => {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const subscribed: unknown[] = [];
  const hub: HubLike = {
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
    invoke: (_method, ...args) => {
      subscribed.push(...args);
      return Promise.resolve();
    },
    on: (event, handler) => void handlers.set(event, handler),
    off: (event) => void handlers.delete(event),
    onreconnecting: () => undefined,
    onreconnected: () => undefined,
    onclose: () => undefined,
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'engineer',
    canControl: true,
    canEngineer: true,
    viewableSubsystems: null,
  } as never);
  await client.fetchQuery(siteQuery);
  await client.fetchQuery(equipmentQuery);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RealtimeProvider connection={new RealtimeConnection(hub)}>
          <GraphicPage
            subsystem={{ id: 'hvac', name: '空調' } as never}
            editing
          />
        </RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  expect(await screen.findByText('26 °C')).toBeTruthy();
  expect(subscribed).toContain('page:hvac:b');
  act(() =>
    handlers.get('ScreenPointSamplesChanged')?.({
      screen: 'page:hvac:b',
      changes: [
        {
          pointId: 'temp',
          value: 27,
          quality: 'good',
          sampledAt: '2026-12-25T01:00:05Z',
        },
      ],
    }),
  );
  expect(await screen.findByText('27 °C')).toBeTruthy();

  // 內容變更通知只重讀讀值，不重讀編輯中的總表版面
  const [boards, snapshots] = [boardReads, snapshotReads];
  act(() =>
    handlers.get('ScreenSnapshotRequired')?.({ screen: 'page:hvac:b' }),
  );
  await waitFor(() => expect(snapshotReads).toBeGreaterThan(snapshots));
  expect(boardReads).toBe(boards);
});

it('頁面沒有對講機設備時不顯示示範的對講機與模擬按鈕', async () => {
  server.use(
    http.get('*/api/site/configuration', () =>
      HttpResponse.json({
        revision: 1,
        plans: [],
        pages: [{ id: 'f3', name: '3F', planId: null, kind: 'plan' }],
        subsystems: [{ id: 'intercom', enabled: true, pageIds: ['f3'] }],
      }),
    ),
    http.get('*/api/screens/:screen/snapshot', () =>
      HttpResponse.json({
        screen: 'page:intercom:f3',
        equipment: [],
        samples: [],
        arming: [],
      }),
    ),
    http.get('*/api/subsystem-graphics/intercom/pages/f3', () =>
      HttpResponse.json({ version: 0, layout: {}, positions: {} }),
    ),
    http.get('*/api/subsystem-graphics/intercom/settings', () =>
      HttpResponse.json({ revision: 0 }),
    ),
    http.get('*/api/capabilities', () => HttpResponse.json([])),
    http.get('*/api/virtual-buttons', () => HttpResponse.json([])),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'operator',
    canControl: true,
    canEngineer: false,
    viewableSubsystems: null,
  } as never);
  await client.fetchQuery(siteQuery);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <GraphicPage
          subsystem={{ id: 'intercom', name: '對講機' } as never}
          editing={false}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );

  expect(await screen.findByText(/3F 還沒有平面圖/)).toBeTruthy();
  expect(screen.queryByText('模擬緊急求救')).toBeNull();
  expect(screen.queryByText(/梯廳對講機/)).toBeNull();
});
