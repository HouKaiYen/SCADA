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
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from 'vitest';
import { sessionQuery } from '@/features/auth';
import { equipmentQuery } from '@/features/equipment';
import { siteQuery } from '@/features/site';
import {
  RealtimeConnection,
  RealtimeProvider,
  type HubLike,
} from '@/shared/realtime';
import { GraphicPage } from './GraphicPages';

/** 依序收到的請求，例如 `snapshot f3`、`layout f3`、`buttons` */
let requests: string[] = [];
let aborted: string[] = [];
/** 還不回應的請求；release 後才回應 */
let held = new Map<string, () => void>();
let readings: Record<string, number> = {};
let failing: string[] = [];

const hold = (name: string) => {
  let release = () => {};
  const wait = new Promise<void>((resolve) => (release = resolve));
  gates.set(name, wait);
  held.set(name, () => {
    gates.delete(name);
    release();
  });
};
const release = (name: string) => held.get(name)?.();
const gates = new Map<string, Promise<void>>();

async function received(name: string, request: Request) {
  requests.push(name);
  request.signal.addEventListener('abort', () => aborted.push(name));
  await gates.get(name);
  return failing.includes(name);
}
const of = (kind: string) =>
  requests.filter((name) => name.startsWith(`${kind} `));

const point = (id: string) => ({
  id,
  name: `溫度 ${id}`,
  unit: '°C',
  decode: { mode: 'registers', format: 'uInt16' },
  alarm: {
    enabled: true,
    condition: 'above',
    threshold: 90,
    text: `${id} 過高`,
    level: 1,
  },
});
const at = (second: number) =>
  `2026-12-27T01:00:${String(second).padStart(2, '0')}.0000000Z`;

/** 七頁平面圖（沒有圖檔，設備以卡片列出），每頁一台設備。 */
const pageIds = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'];
let subsystem = 'hvac';
let boardPage: string | undefined;
/** 有平面圖檔時所有頁面共用 */
let plans: { id: string; name: string; width: number; height: number }[] = [];

const server = setupServer(
  http.get('*/api/site/configuration', () =>
    HttpResponse.json({
      revision: 1,
      plans,
      pages: pageIds.map((id) => ({
        id,
        name: id.toUpperCase(),
        planId: plans[0]?.id ?? null,
        kind: id === boardPage ? 'board' : 'plan',
      })),
      subsystems: [{ id: subsystem, enabled: true, pageIds }],
    }),
  ),
  http.get('*/api/screens/:screen/snapshot', async ({ params, request }) => {
    const id = String(params.screen).split(':')[2];
    if (await received(`snapshot ${id}`, request))
      return HttpResponse.json({}, { status: 500 });
    return HttpResponse.json({
      screen: params.screen,
      equipment: [
        {
          id: `e-${id}`,
          name: `設備 ${id}`,
          subsystemId: subsystem,
          pageId: id,
          points: [point(id)],
        },
      ],
      samples: [
        {
          pointId: id,
          value: readings[id] ?? 20,
          quality: 'good',
          version: at(1),
        },
      ],
      arming: [],
    });
  }),
  http.get('*/api/subsystem-graphics/:sub/pages/:page', async (call) => {
    const id = String(call.params.page);
    if (await received(`layout ${id}`, call.request))
      return HttpResponse.json({}, { status: 500 });
    return HttpResponse.json({ version: 3, positions: [], lights: [] });
  }),
  http.get('*/api/subsystem-graphics/:sub/pages/:page/board', () =>
    HttpResponse.json({ version: 0, sections: [] }),
  ),
  http.get('*/api/subsystem-graphics/:sub/settings', async ({ request }) => {
    await received('settings', request);
    return HttpResponse.json({
      revision: 1,
      markerSize: 24,
      showLabels: false,
    });
  }),
  http.get('*/api/subsystem-graphics/locks', () => HttpResponse.json([])),
  http.put('*/api/subsystem-graphics/:sub/pages/:page/lock', () =>
    HttpResponse.json({}),
  ),
  http.delete(
    '*/api/subsystem-graphics/:sub/pages/:page/lock',
    () => new HttpResponse(null, { status: 204 }),
  ),
  http.get('*/api/plans/:id', () => new HttpResponse(null, { status: 404 })),
  http.get('*/api/equipment', () => HttpResponse.json([])),
  http.get('*/api/equipment/points', () => HttpResponse.json([])),
  http.get('*/api/alarm-groups', () =>
    HttpResponse.json({
      revision: 1,
      groups: [
        {
          id: 'g',
          name: '全棟火警',
          level: '重大',
          pageId: null,
          category: null,
          icon: null,
          members: [
            { pointId: 'f3', code: null },
            { pointId: 'f7', code: null },
          ],
        },
      ],
    }),
  ),
  http.get('*/api/alarms', () => HttpResponse.json([])),
  http.get('*/api/capabilities', () => HttpResponse.json([])),
  http.get('*/api/virtual-buttons', async ({ request }) => {
    await received('buttons', request);
    return HttpResponse.json([]);
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  requests = [];
  aborted = [];
  held = new Map();
  gates.clear();
  readings = {};
  failing = [];
  subsystem = 'hvac';
  boardPage = undefined;
  plans = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  for (const open of held.values()) open();
  cleanup();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

async function open({ editing = false, page = 'f3' } = {}) {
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
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'someone',
    canControl: true,
    canEngineer: editing,
    viewableSubsystems: null,
  } as never);
  await client.fetchQuery(siteQuery);
  if (editing) await client.fetchQuery(equipmentQuery);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/?page=${page}`]}>
        <RealtimeProvider connection={new RealtimeConnection(hub)}>
          <GraphicPage
            subsystem={{ id: subsystem, name: '測試' } as never}
            editing={editing}
          />
        </RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const push = (screenId: string, value: number, second: number) =>
    act(() =>
      handlers.get('ScreenPointSamplesChanged')?.({
        screen: `page:${subsystem}:${screenId}`,
        changes: [
          {
            pointId: screenId,
            value,
            quality: 'good',
            version: at(second),
          },
        ],
      }),
    );
  const notify = (screenId: string) =>
    act(() =>
      handlers.get('ScreenSnapshotRequired')?.({
        screen: `page:${subsystem}:${screenId}`,
      }),
    );
  return { push, notify };
}

const goTo = (id: string) =>
  fireEvent.click(screen.getByRole('button', { name: id.toUpperCase() }));
const shows = (id: string) =>
  screen.findByRole('article', { name: `設備 ${id}` });
/** 等待背景的請求都送出 */
const settle = () =>
  act(() => new Promise((resolve) => setTimeout(resolve, 60)));

it('進入子系統只請求目前頁；顯示後才在背景預抓上一頁與下一頁', async () => {
  hold('snapshot f3');
  await open();
  await waitFor(() => expect(requests).toContain('snapshot f3'));
  await settle();
  expect(of('snapshot')).toEqual(['snapshot f3']);
  expect(of('layout')).toEqual(['layout f3']);

  release('snapshot f3');
  await shows('f3');
  await waitFor(() => expect(of('snapshot')).toHaveLength(3));
  await settle();
  expect(of('snapshot').slice(1).sort()).toEqual([
    'snapshot f2',
    'snapshot f4',
  ]);
  expect(of('layout').slice(1).sort()).toEqual(['layout f2', 'layout f4']);
  expect(requests.filter((name) => name === 'settings')).toHaveLength(1);
});

it('虛擬按鍵與快照同時請求，不等快照回來', async () => {
  hold('snapshot f3');
  await open();
  await waitFor(() => expect(requests).toContain('buttons'));
  expect(screen.queryByRole('article')).toBeNull();
  release('snapshot f3');
  await shows('f3');
});

it('換到預抓過的頁面立即顯示，只重讀該頁並預抓新的鄰頁', async () => {
  await open();
  await shows('f3');
  await waitFor(() => expect(of('layout')).toHaveLength(3));
  await settle();
  requests = [];

  goTo('f4');
  // 預抓過的內容不經過讀取中的畫面
  expect(screen.getByRole('article', { name: '設備 f4' })).toBeTruthy();
  expect(screen.queryByRole('article', { name: '設備 f3' })).toBeNull();
  await waitFor(() => expect(of('snapshot')).toHaveLength(2));
  await settle();
  expect(of('snapshot').sort()).toEqual(['snapshot f4', 'snapshot f5']);
  expect(of('layout')).toEqual(['layout f5']);
});

it('換到沒讀過的頁面：中止舊頁的請求，不顯示舊頁內容', async () => {
  await open();
  await shows('f3');
  await waitFor(() => expect(of('layout')).toHaveLength(3));
  await settle();
  requests = [];

  hold('snapshot f6');
  goTo('f6');
  await waitFor(() => expect(requests).toContain('snapshot f6'));
  expect(screen.queryByRole('article')).toBeNull();
  goTo('f1');
  await waitFor(() => expect(aborted).toContain('snapshot f6'));
  await shows('f1');
  release('snapshot f6');
  await settle();
  expect(screen.queryByRole('article', { name: '設備 f6' })).toBeNull();
  expect(of('snapshot').sort()).toEqual([
    'snapshot f1',
    'snapshot f2',
    'snapshot f6',
  ]);
});

it('預抓的頁不影響目前頁讀值；換回來時保留已推送的讀值', async () => {
  hold('snapshot f4');
  const { push } = await open();
  await shows('f3');
  push('f3', 27, 5);
  expect(await screen.findByText('27 °C')).toBeTruthy();
  release('snapshot f4');
  await settle();
  expect(screen.getByText('27 °C')).toBeTruthy();

  goTo('f4');
  await shows('f4');
  await settle();
  hold('snapshot f3');
  goTo('f3');
  // 重讀還沒回來：顯示最後收到的讀值，而不是第一次快照的舊值
  expect(await screen.findByText('27 °C')).toBeTruthy();
  readings.f3 = 31;
  release('snapshot f3');
  expect(await screen.findByText('31 °C')).toBeTruthy();
});

it('內容變更通知只重讀目前頁', async () => {
  const { notify } = await open();
  await shows('f3');
  await waitFor(() => expect(of('layout')).toHaveLength(3));
  await settle();
  requests = [];
  readings.f3 = 33;
  notify('f3');
  expect(await screen.findByText('33 °C')).toBeTruthy();
  await settle();
  expect(requests).toEqual(['snapshot f3']);
});

it('預抓失敗不影響目前頁；換過去時重新請求', async () => {
  failing = ['snapshot f4', 'layout f4'];
  await open();
  await shows('f3');
  await waitFor(() => expect(requests).toContain('layout f4'));
  await settle();
  expect(screen.getByRole('article', { name: '設備 f3' })).toBeTruthy();
  failing = [];
  goTo('f4');
  await shows('f4');
});

it('目前頁讀取失敗時仍可換到其他頁，也可重新讀取', async () => {
  failing = ['layout f3'];
  await open();
  await screen.findByRole('alert');
  goTo('f4');
  await shows('f4');
  goTo('f3');
  failing = [];
  await shows('f3');
});

it('版面還沒讀到時不能編輯', async () => {
  plans = [{ id: 'p1', name: '平面圖', width: 1515, height: 1080 }];
  hold('layout f3');
  await open({ editing: true });
  await waitFor(() => expect(requests).toContain('layout f3'));
  await settle();
  expect(screen.queryByRole('heading', { name: '圖控編輯' })).toBeNull();
  release('layout f3');
  await screen.findByRole('heading', { name: '圖控編輯' });
});

it('版面預抓失敗後換過去，重新讀到前也不能編輯', async () => {
  plans = [{ id: 'p1', name: '平面圖', width: 1515, height: 1080 }];
  failing = ['layout f4'];
  await open({ editing: true });
  await screen.findByRole('heading', { name: '圖控編輯' });
  await waitFor(() => expect(requests).toContain('layout f4'));
  await settle();
  failing = [];
  hold('layout f4');
  goTo('f4');
  await settle();
  expect(screen.queryByRole('heading', { name: '圖控編輯' })).toBeNull();
  release('layout f4');
  await screen.findByRole('heading', { name: '圖控編輯' });
});

it('消防尚未設定的總表仍讀取整個子系統，群組涵蓋其他頁的成員', async () => {
  subsystem = 'fire';
  boardPage = 'f3';
  await open();
  expect(await screen.findByText('全棟火警')).toBeTruthy();
  await settle();
  // 總表的內容另外讀取，沒有平面圖版面
  expect(of('layout')).not.toContain('layout f3');
  expect(new Set(of('snapshot'))).toEqual(
    new Set(pageIds.map((id) => `snapshot ${id}`)),
  );
  fireEvent.click(screen.getByRole('button', { name: /全棟火警/ }));
  expect(await screen.findByText(/溫度 f7/)).toBeTruthy();
});
