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
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { sessionQuery } from '@/features/auth';
import {
  RealtimeConnection,
  RealtimeProvider,
  type HubLike,
} from '@/shared/realtime';
import { EnergyMonitor } from './EnergyMonitor';

vi.mock('@/shared/charts', async (original) => ({
  ...(await original<object>()),
  CompareBars: () => null,
  SharePie: () => null,
}));

const server = setupServer(
  http.get('*/api/meter-card-orders/:kind', () =>
    HttpResponse.json({ revision: 0, equipmentIds: [] }),
  ),
  http.get('*/api/virtual-meters', () => HttpResponse.json([])),
  http.get('*/api/meters', () =>
    HttpResponse.json([
      {
        equipmentId: 'w',
        revision: 1,
        kind: 'water',
        moduleId: null,
        items: ['flow'],
        display: null,
        points: [{ pointId: 'flow', item: 'flow' }],
      },
    ]),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

const at = (second: number) => `2026-12-25T06:00:0${second}.000000Z`;
const snapshot = (value: number | null, quality: string, version = at(1)) => ({
  screen: 'energy:water',
  equipment: [
    {
      id: 'w',
      name: '總水表',
      subsystemId: 'energy',
      pageId: null,
      points: [
        {
          id: 'flow',
          name: '瞬間流量',
          unit: 'm³/h',
          decode: { mode: 'registers', format: 'uint16' },
        },
      ],
    },
  ],
  samples: [{ pointId: 'flow', value, quality, version }],
  arming: [],
});

/** 操作員開啟水表頁；emit 模擬伺服器推送。 */
function open(kind: 'electric' | 'water' = 'water') {
  const handlers = new Map<string, (payload: unknown) => void>();
  const hub = {
    on: (event: string, handler: (payload: unknown) => void) =>
      void handlers.set(event, handler),
    off: vi.fn(),
    onreconnecting: vi.fn(),
    onreconnected: vi.fn(),
    onclose: vi.fn(),
    start: vi.fn(() => Promise.resolve()),
    stop: vi.fn(() => Promise.resolve()),
    invoke: vi.fn(() => Promise.resolve()),
  };
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'operator',
    canEngineer: false,
    viewableSubsystems: [],
  } as never);
  render(
    <QueryClientProvider client={client}>
      <RealtimeProvider
        connection={new RealtimeConnection(hub as unknown as HubLike)}
      >
        <MemoryRouter>
          <EnergyMonitor kind={kind} />
        </MemoryRouter>
      </RealtimeProvider>
    </QueryClientProvider>,
  );
  return {
    hub,
    emit: (event: string, payload: unknown) =>
      act(() => handlers.get(event)?.(payload)),
  };
}

it('操作員看到伺服器的水表與讀值，推送後數值跟著更新', async () => {
  server.use(
    http.get('*/api/screens/:screen/snapshot', ({ params }) =>
      params.screen === 'energy:water'
        ? HttpResponse.json(snapshot(12, 'good'))
        : new HttpResponse(null, { status: 404 }),
    ),
  );
  const { hub, emit } = open();
  expect(await screen.findByText('總水表')).toBeTruthy();
  expect(screen.getByText('12.0')).toBeTruthy();
  expect(screen.getByRole('link', { name: '水表' })).toBeTruthy();
  expect(screen.queryByRole('link', { name: '費率' })).toBeNull();
  await waitFor(() =>
    expect(hub.invoke).toHaveBeenCalledWith('SubscribeScreen', 'energy:water'),
  );
  emit('ScreenPointSamplesChanged', {
    screen: 'energy:water',
    changes: [{ pointId: 'flow', value: 34, quality: 'good', version: at(2) }],
  });
  expect(await screen.findByText('34.0')).toBeTruthy();
  emit('ScreenPointSamplesChanged', {
    screen: 'energy:water',
    changes: [
      { pointId: 'flow', value: null, quality: 'commFault', version: at(3) },
    ],
  });
  expect(await screen.findByText('離線')).toBeTruthy();
});

it('讀不到即時資料時說明並可重試', async () => {
  server.use(
    http.get(
      '*/api/screens/:screen/snapshot',
      () => new HttpResponse(null, { status: 500 }),
    ),
  );
  open();
  expect(await screen.findByRole('button', { name: /重/ })).toBeTruthy();
  expect(screen.queryByText('總水表')).toBeNull();
});

it('卡片表色與用量及即時分析的色標一致，取消勾選仍保留顏色', async () => {
  server.use(
    http.get('*/api/screens/energy:water/snapshot', () =>
      HttpResponse.json(snapshot(12, 'good')),
    ),
    http.get('*/api/meter-usages', () =>
      HttpResponse.json({
        items: [
          { id: 'w', name: '總水表', virtual: false, usage: 25, live: 12 },
        ],
      }),
    ),
    http.get('*/api/meter-comparisons/water', () =>
      HttpResponse.json({ subjectIds: ['w'], totalId: null }),
    ),
    http.put('*/api/meter-comparisons/water', async ({ request }) =>
      HttpResponse.json(await request.json()),
    ),
  );
  open();
  const card = (await screen.findByRole('heading', { name: '總水表' })).closest(
    'article',
  )!;
  const tint = document.createElement('span');
  const header = card.querySelector('header')!;
  tint.style.color = header.style.getPropertyValue('--meter-card-color');
  const color = tint.style.color;
  expect(color).toBeTruthy();
  expect(card.style.borderColor).toBe('');
  for (const view of ['用量分析', '即時分析']) {
    fireEvent.click(screen.getByRole('button', { name: view }));
    const meter = await screen.findByRole('checkbox', { name: '總水表' });
    const swatch = () =>
      meter.parentElement!.querySelector<HTMLElement>('.analysis__swatch')!
        .style.background;
    expect(swatch()).toBe(color);
    if (view === '用量分析') {
      fireEvent.click(meter);
      expect(swatch()).toBe(color);
    }
  }
});

it('成員卡片隱藏的虛功率仍計入虛擬電表', async () => {
  const point = (id: string, name: string, unit: string) => ({
    id,
    name,
    unit,
    decode: { mode: 'registers', format: 'uint16' },
  });
  server.use(
    http.get('*/api/meters', () =>
      HttpResponse.json([
        {
          equipmentId: 'm',
          revision: 1,
          kind: 'electric',
          moduleId: null,
          items: ['power', 'reactivePower'],
          display: ['power'],
          points: [
            { pointId: 'p', item: 'power' },
            { pointId: 'q', item: 'reactivePower' },
          ],
        },
      ]),
    ),
    http.get('*/api/virtual-meters', () =>
      HttpResponse.json([
        {
          id: 'v',
          revision: 1,
          name: '空調',
          memberIds: ['m'],
          items: ['power', 'reactivePower', 'powerFactor', 'energy'],
        },
      ]),
    ),
    http.get('*/api/demand-shedding/:rest*', () => HttpResponse.json(null)),
    http.get('*/api/screens/:screen/snapshot', () =>
      HttpResponse.json({
        screen: 'energy:electric',
        equipment: [
          {
            id: 'm',
            name: '空調主機',
            subsystemId: 'energy',
            pageId: null,
            points: [point('p', '功率', 'kW'), point('q', '虛功率', 'kvar')],
          },
        ],
        samples: [
          { pointId: 'p', value: 30, quality: 'good', version: at(1) },
          { pointId: 'q', value: 40, quality: 'good', version: at(1) },
        ],
        arming: [],
      }),
    ),
  );
  open('electric');
  const cardOf = (name: string) =>
    screen.getByRole('heading', { name }).closest('article')!.textContent;
  await screen.findByRole('heading', { name: '空調' });
  expect(cardOf('空調主機')).not.toContain('虛功率');
  expect(cardOf('空調')).toContain('虛功率40.0 kvar');
  expect(cardOf('空調')).toContain('功率因數0.60');
});
