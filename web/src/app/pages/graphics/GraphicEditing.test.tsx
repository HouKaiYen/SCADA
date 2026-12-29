// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
import { answerConfirm } from '@/shared/test';
import { sessionQuery } from '@/features/auth';
import { equipmentQuery } from '@/features/equipment';
import { siteQuery } from '@/features/site';
import { GraphicPage } from './GraphicPages';

const devices = ['冷氣一', '冷氣二', '冷氣三'].map((name, i) => ({
  name,
  id: 'e' + i,
  subsystemId: 'hvac',
  pageId: i === 2 ? 'f2' : 'f1',
  revision: 1,
  pointCount: 0,
}));
devices.push({
  ...devices[0],
  id: 'remote',
  name: '外部設備',
  subsystemId: 'water',
  placements: [{ subsystemId: 'hvac', pageId: 'f1' }],
} as (typeof devices)[number]);
const equipmentDisplay = devices.map(({ id }) => ({
  equipmentId: id,
  showMarkerName: false,
  showBesidePlan: false,
}));
let persisted = equipmentDisplay;
const saved: unknown[] = [];
let fail = false;
const plan = { id: 'p1', name: '平面圖', width: 1515, height: 1080 };
const layout = (version: number) => ({ version, positions: [], lights: [] });
const server = setupServer(
  http.get('*/api/site/configuration', () =>
    HttpResponse.json({
      revision: 1,
      plans: [plan],
      pages: [
        { id: 'f1', name: '1F', planId: 'p1', kind: 'plan' },
        { id: 'f2', name: '2F', planId: 'p1', kind: 'plan' },
      ],
      subsystems: [{ id: 'hvac', enabled: true, pageIds: ['f1', 'f2'] }],
    }),
  ),
  http.get('*/api/virtual-buttons', () => HttpResponse.json([])),
  http.get('*/api/equipment', () => HttpResponse.json(devices)),
  http.get('*/api/equipment/points', () => HttpResponse.json([])),
  http.get('*/api/screens/:screen/snapshot', ({ params }) =>
    HttpResponse.json({
      screen: params.screen,
      equipment: [],
      samples: [],
      arming: [],
    }),
  ),
  http.get('*/api/subsystem-graphics/hvac/pages/:page', () =>
    HttpResponse.json(layout(1)),
  ),
  http.put('*/api/subsystem-graphics/hvac/pages/:page', async () =>
    HttpResponse.json(layout(2)),
  ),
  http.get('*/api/subsystem-graphics/hvac/settings', () =>
    HttpResponse.json({
      revision: 1,
      markerSize: 24,
      showLabels: false,
      equipmentDisplay: persisted,
    }),
  ),
  http.put('*/api/subsystem-graphics/hvac/settings', async ({ request }) => {
    if (fail) return HttpResponse.json({}, { status: 500 });
    const body = (await request.json()) as {
      equipmentDisplay: typeof equipmentDisplay;
    };
    saved.push(body);
    persisted = equipmentDisplay.map(
      (item) =>
        body.equipmentDisplay.find(
          (row) => row.equipmentId === item.equipmentId,
        ) ?? item,
    );
    return HttpResponse.json({
      revision: 2,
      markerSize: 24,
      showLabels: false,
      equipmentDisplay: persisted,
    });
  }),
  http.get('*/api/subsystem-graphics/locks', () => HttpResponse.json([])),
  http.put('*/api/subsystem-graphics/hvac/pages/:page/lock', () =>
    HttpResponse.json({}),
  ),
  http.delete(
    '*/api/subsystem-graphics/hvac/pages/:page/lock',
    () => new HttpResponse(null, { status: 204 }),
  ),
  http.get('*/api/alarm-groups', () =>
    HttpResponse.json({ revision: 0, groups: [] }),
  ),
  http.get('*/api/alarms', () => HttpResponse.json([])),
  http.get('*/api/capabilities', () => HttpResponse.json([])),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  fail = false;
  persisted = equipmentDisplay;
  saved.length = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

async function open() {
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
        <GraphicPage
          subsystem={{ id: 'hvac', name: '空調' } as never}
          editing
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByRole('heading', { name: '圖控編輯' });
}

const openCard = (name = '冷氣一') =>
  fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));
const labels = () =>
  screen.getByRole('checkbox', { name: /冷氣[一三].*在標記下方顯示設備名稱/ });
const save = () => screen.getByRole('button', { name: '儲存' });

it('修改後可儲存並顯示已儲存', async () => {
  await open();
  expect(save()).toHaveProperty('disabled', true);
  expect(
    screen.getByRole('button', { name: '恢復本頁預設位置' }),
  ).toHaveProperty('disabled', true);

  openCard();
  fireEvent.click(labels());
  expect(screen.getByText('有未儲存的變更。')).toBeTruthy();
  fireEvent.click(save());

  expect(
    await screen.findByText('已儲存，監控圖控重新載入後更新。'),
  ).toBeTruthy();
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({
    equipmentDisplay: [
      { equipmentId: 'e0', showMarkerName: true, showBesidePlan: false },
    ],
  });
  expect(save()).toHaveProperty('disabled', true);
});

it('儲存失敗顯示原因，可重新讀取', async () => {
  fail = true;
  await open();
  openCard();
  fireEvent.click(labels());
  fireEvent.click(save());

  await screen.findByText('尚未儲存，請看圖控編輯的說明。');
  fireEvent.click(screen.getByRole('button', { name: '重新讀取' }));

  await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(save()).toHaveProperty('disabled', true);
});

it('有未儲存變更時切換頁面先確認', async () => {
  await open();
  openCard();
  fireEvent.click(labels());

  fireEvent.click(screen.getByRole('button', { name: /2F/ }));
  await answerConfirm(false);
  expect(screen.getByText('有未儲存的變更。')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /2F/ }));
  await answerConfirm(true);
  expect(screen.queryByText('有未儲存的變更。')).toBeNull();
  openCard('冷氣三');
  expect(labels()).toHaveProperty('checked', false);
});

it('放棄變更切換頁面後，不留下上一頁的儲存錯誤', async () => {
  fail = true;
  await open();
  openCard();
  fireEvent.click(labels());
  fireEvent.click(save());
  await screen.findByText('尚未儲存，請看圖控編輯的說明。');

  fireEvent.click(screen.getByRole('button', { name: /2F/ }));
  await answerConfirm(true);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('在標記卡片內逐台獨立設定名稱及卡片', async () => {
  await open();
  expect(screen.queryByRole('checkbox', { name: /顯示在平面圖旁/ })).toBeNull();
  openCard();
  const cardId = screen
    .getByRole('button', { name: /冷氣一/ })
    .getAttribute('aria-controls');
  expect(document.getElementById(cardId ?? '')?.contains(labels())).toBe(true);
  fireEvent.click(labels());
  openCard('冷氣二');
  fireEvent.click(
    screen.getByRole('checkbox', { name: /冷氣二.*顯示在平面圖旁/ }),
  );
  expect(
    screen.getByRole('checkbox', { name: /冷氣一.*顯示在平面圖旁/ }),
  ).toHaveProperty('checked', false);
  expect(
    screen.getByRole('checkbox', { name: /冷氣二.*在標記下方/ }),
  ).toHaveProperty('checked', false);
  expect(screen.queryByRole('checkbox', { name: /冷氣三/ })).toBeNull();
  expect(screen.queryByRole('checkbox', { name: /外部設備/ })).toBeNull();
  fireEvent.click(save());
  await vi.waitFor(() =>
    expect(saved[0]).toMatchObject({
      equipmentDisplay: [
        { equipmentId: 'e0', showMarkerName: true, showBesidePlan: false },
        { equipmentId: 'e1', showMarkerName: false, showBesidePlan: true },
      ],
    }),
  );
  await screen.findByText('已儲存，監控圖控重新載入後更新。');
  cleanup();
  await open();
  openCard();
  openCard('冷氣二');
  expect(labels()).toHaveProperty('checked', true);
  expect(
    screen.getByRole('checkbox', { name: /冷氣二.*顯示在平面圖旁/ }),
  ).toHaveProperty('checked', true);
});
