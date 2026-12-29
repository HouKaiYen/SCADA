// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { alarmGroupsQuery } from '@/features/alarms';
import { sessionQuery } from '@/features/auth';
import { pageScreensQuery } from '@/features/equipment';

import { PointBoardMonitor } from './PointBoardMonitor';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  localStorage.clear();
});
afterAll(() => server.close());

const point = (id: string, name: string) => ({
  id,
  name,
  decode: { mode: 'direct' },
  offText: '正常',
  onText: '火警',
  alarm: { enabled: true, condition: 'on', text: `${name}火警`, level: 1 },
});

it('群組格的觸發與未確認取自伺服器事件，確認送到伺服器', async () => {
  let events = [
    {
      id: 'a1',
      name: '4F 火警',
      category: 'fire',
      level: null,
      alarmText: '4F 火警',
      subsystemId: 'fire',
      raisedAt: '2026-12-24T01:00:00Z',
      recoveredAt: null,
      acknowledgedAt: null as string | null,
      acknowledgedBy: null,
      triggeredPointIds: ['smoke'],
    },
  ];
  server.use(
    http.get('*/api/screens/:screen/snapshot', () =>
      HttpResponse.json({
        screen: 'page:fire:p',
        equipment: [
          {
            id: 'panel',
            name: '4F 探測器',
            subsystemId: 'fire',
            pageId: 'p',
            points: [point('smoke', '偵煙'), point('heat', '偵溫')],
          },
        ],
        samples: [
          { pointId: 'smoke', value: 0, quality: 'good' },
          { pointId: 'heat', value: 1, quality: 'good' },
        ],
        arming: [],
      }),
    ),
    http.get('*/api/subsystem-graphics/fire/pages/p/board', () =>
      HttpResponse.json({
        version: 1,
        sections: [
          {
            id: 's',
            title: '火警',
            items: [
              { kind: 'group', id: 'g' },
              // 這個瀏覽器沒有的群組不顯示
              { kind: 'group', id: 'unknown' },
            ],
          },
        ],
      }),
    ),
    http.get('*/api/alarms', () => HttpResponse.json(events)),
    http.put('*/api/alarms/a1/acknowledgement', () => {
      events = [{ ...events[0], acknowledgedAt: '2026-12-24T01:01:00Z' }];
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'operator',
    canControl: true,
  } as never);
  await client.fetchQuery(pageScreensQuery('fire', ['p'], true));
  server.use(
    http.get('*/api/alarm-groups', () =>
      HttpResponse.json({
        revision: 1,
        groups: [
          {
            id: 'g',
            name: '4F 火警群組',
            level: '重大',
            pageId: null,
            category: null,
            icon: null,
            members: [
              { pointId: 'smoke', code: null },
              { pointId: 'heat', code: null },
            ],
          },
        ],
      }),
    ),
  );
  await client.fetchQuery(alarmGroupsQuery);

  render(
    <QueryClientProvider client={client}>
      <PointBoardMonitor subsystemId="fire" page={{ id: 'p', name: '4F' }} />
    </QueryClientProvider>,
  );

  const tile = await screen.findByRole('button', {
    name: '4F 火警群組：1 點觸發，未確認',
  });
  fireEvent.click(tile);
  expect(screen.queryByRole('button', { name: /模擬/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '確認警報' }));
  await waitFor(() =>
    expect(tile.getAttribute('aria-label')).toBe('4F 火警群組：1 點觸發'),
  );
  expect(screen.queryByRole('button', { name: '確認警報' })).toBeNull();
});

it('沒有點位的設備與群組顯示無點位，不顯示正常', async () => {
  server.use(
    http.get('*/api/screens/:screen/snapshot', () =>
      HttpResponse.json({
        screen: 'page:fire:p',
        equipment: [
          { id: 'panel', name: '受信總機', subsystemId: 'fire', points: [] },
        ],
        samples: [],
        arming: [],
      }),
    ),
    http.get('*/api/subsystem-graphics/fire/pages/p/board', () =>
      HttpResponse.json({
        version: 1,
        sections: [
          {
            id: 's',
            title: '',
            items: [
              { kind: 'equipment', id: 'panel' },
              { kind: 'group', id: 'empty' },
            ],
          },
        ],
      }),
    ),
    http.get('*/api/alarms', () => HttpResponse.json([])),
    http.get('*/api/alarm-groups', () =>
      HttpResponse.json({
        revision: 1,
        groups: [
          {
            id: 'empty',
            name: '空群組',
            level: '重大',
            pageId: null,
            category: null,
            icon: null,
            members: [],
          },
        ],
      }),
    ),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'operator',
    canControl: true,
  } as never);
  await client.fetchQuery(pageScreensQuery('fire', ['p'], true));
  await client.fetchQuery(alarmGroupsQuery);
  render(
    <QueryClientProvider client={client}>
      <PointBoardMonitor subsystemId="fire" page={{ id: 'p', name: '4F' }} />
    </QueryClientProvider>,
  );

  for (const name of ['受信總機：無點位', '空群組：無點位']) {
    const tile = await screen.findByRole('button', { name });
    expect(tile.closest('[data-tone]')?.getAttribute('data-tone')).toBe(
      'offline',
    );
  }
});
