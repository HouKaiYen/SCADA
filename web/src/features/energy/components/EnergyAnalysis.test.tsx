// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ComponentProps } from 'react';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { builtPlans, builtVersion } from '../model/rate-fixtures';
import { EnergyAnalysis } from './EnergyAnalysis';

// jsdom 沒有畫布
vi.mock('@/shared/charts', async (original) => ({
  ...(await original<object>()),
  CompareBars: ({ label }: { label: string }) => <div>圖：{label}</div>,
  SharePie: ({ label }: { label: string }) => <div>圖：{label}</div>,
}));

const item = (id: string, name: string, usage: number | null) => ({
  id,
  name,
  virtual: false,
  live: 1,
  usage,
  previous: 80,
  lastYear: null,
});
const puts: { path: string; body: unknown }[] = [];
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  puts.length = 0;
  server.resetHandlers();
});
afterAll(() => server.close());

const settings = {
  virtualMeters: [],
  orders: {
    electric: { revision: 0, equipmentIds: [] },
    water: { revision: 0, equipmentIds: [] },
  },
};
function open(props: Partial<ComponentProps<typeof EnergyAnalysis>>) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, { username: 'op' } as never);
  render(
    <QueryClientProvider client={client}>
      <EnergyAnalysis
        kind="electric"
        view="compare"
        settings={settings}
        {...props}
      />
    </QueryClientProvider>,
  );
}
const put = (path: string) =>
  http.put(path, async ({ request }) => {
    const body = await request.json();
    puts.push({ path: new URL(request.url).pathname, body });
    return HttpResponse.json(body as object);
  });

it('同期比較顯示伺服器的用量，沒有去年資料時改用上一期；勾選存到帳號', async () => {
  server.use(
    http.get('*/api/meter-usages', () =>
      HttpResponse.json({
        items: [item('a', '電表 A', 100), item('b', '電表 B', null)],
      }),
    ),
    http.get('*/api/meter-comparisons/electric', () =>
      HttpResponse.json({ subjectIds: null, totalId: null }),
    ),
    put('*/api/meter-comparisons/electric'),
  );
  open({});
  expect(await screen.findByText('100 kWh')).toBeTruthy();
  expect(screen.getByText('▲ 25.0%')).toBeTruthy();
  expect(screen.getByText(/沒有去年資料，改與上一期比較/)).toBeTruthy();
  expect(screen.queryByText(/示範/)).toBeNull();

  fireEvent.click(screen.getByRole('checkbox', { name: /電表 B/ }));
  await waitFor(() =>
    expect(puts).toEqual([
      {
        path: '/api/meter-comparisons/electric',
        body: { subjectIds: ['a'], totalId: null },
      },
    ]),
  );
});

const tariff = (caliber: number | null) => ({
  revision: 3,
  billingId: null,
  effectiveBillingId: 'a',
  caliber,
  shownPlanIds: caliber ? ['twc'] : ['high-two'],
});
const billing = {
  billingId: 'a',
  name: '總表',
  virtual: false,
  from: '2026-11-30T16:00:00Z',
  to: '2026-12-01T03:00:00Z',
  hours: [
    { at: '2026-12-01T01:00:00Z', usage: 30, maxKw: 262 },
    // 沒有保存用量但有功率：不計電費，仍用來判斷超約
    { at: '2026-12-01T02:00:00Z', usage: null, maxKw: 280 },
  ],
  maxDemand: { at: '2026-12-01T02:15:00Z', kw: 280 },
};
const ratePlans = (plans = builtPlans) =>
  http.get('*/api/tariff-plans', () => HttpResponse.json(plans));
const subjects = http.get('*/api/meter-usages', () =>
  HttpResponse.json({ items: [item('a', '總表', 100)] }),
);

it('電價分析使用計費表本月用量與需量卸載的契約容量，缺資料時說明', async () => {
  server.use(
    subjects,
    ratePlans(),
    http.get('*/api/tariff-settings/electric', () =>
      HttpResponse.json(tariff(null)),
    ),
    http.get('*/api/billing-usages/electric', () => HttpResponse.json(billing)),
    http.get('*/api/energy/demand-shedding/settings', () =>
      HttpResponse.json({ revision: 1, contractKw: 250, stages: [] }),
    ),
  );
  open({ view: 'cost' });
  expect(await screen.findByText('總表')).toBeTruthy();
  expect(screen.getByText(/契約容量 250 kW/)).toBeTruthy();
  expect(screen.getByText(/最高需量 280 kW（12\/1 10:15）/)).toBeTruthy();
  expect(screen.getByText(/1 小時沒有保存的用量/)).toBeTruthy();
  expect(screen.getAllByRole('row')).toHaveLength(2);
  // 超出 30 kW：25 kW 按 2 倍、5 kW 按 3 倍
  const row = screen.getByRole('row', { name: /高壓電力/ });
  expect(within(row).getByText('10,849')).toBeTruthy();
  expect(screen.getByText(/台電 2025\/10\/01 起實施的電價表/)).toBeTruthy();
  expect(screen.getByText(/未計功率因數調整/)).toBeTruthy();
  expect(screen.getByText('採用 2000/01/01 起的費率')).toBeTruthy();
  expect(screen.queryByText(/天數比例/)).toBeNull();
});

it.each([
  [true, 1],
  [false, 0],
])(
  '沒有契約容量時只對工程人員說明填寫位置（工程區 %s）',
  async (engineering, count) => {
    server.use(
      subjects,
      ratePlans(),
      http.get('*/api/tariff-settings/electric', () =>
        HttpResponse.json(tariff(null)),
      ),
      http.get('*/api/billing-usages/electric', () =>
        HttpResponse.json(billing),
      ),
      http.get('*/api/energy/demand-shedding/settings', () =>
        HttpResponse.json({ revision: 1, contractKw: null, stages: [] }),
      ),
    );
    open({ view: 'cost', engineering });
    expect(await screen.findByText(/沒有契約容量/)).toBeTruthy();
    expect(screen.queryAllByText(/不必啟用卸載/)).toHaveLength(count);
  },
);

it('工程區儲存水表口徑', async () => {
  server.use(
    subjects,
    ratePlans(),
    http.get('*/api/tariff-settings/water', () =>
      HttpResponse.json(tariff(50)),
    ),
    http.get('*/api/billing-usages/water', () => HttpResponse.json(billing)),
    put('*/api/tariff-settings/water'),
  );
  open({ kind: 'water', view: 'cost', engineering: true });
  fireEvent.change(await screen.findByLabelText('水表口徑'), {
    target: { value: '75' },
  });
  expect(screen.getByText('有未儲存的變更。')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '儲存水費設定' }));
  await waitFor(() =>
    expect(puts[0]?.body).toEqual({
      revision: 3,
      billingId: null,
      caliber: 75,
      shownPlanIds: ['twc'],
    }),
  );
});

it('本月跨生效日期時列出分段與比例規則', async () => {
  server.use(
    subjects,
    ratePlans(
      builtPlans.map((plan) => ({
        ...plan,
        versions: [...plan.versions, builtVersion(plan.id, '2026-12-16')],
      })),
    ),
    http.get('*/api/tariff-settings/water', () =>
      HttpResponse.json(tariff(50)),
    ),
    http.get('*/api/billing-usages/water', () => HttpResponse.json(billing)),
  );
  open({ kind: 'water', view: 'cost' });
  expect(
    await screen.findByText('12/1～12/15 採用 2000/01/01 起的費率（15 天）'),
  ).toBeTruthy();
  expect(
    screen.getByText('12/16～12/31 採用 2026/12/16 起的費率（16 天）'),
  ).toBeTruthy();
  expect(screen.getByText(/按各版本涵蓋的天數比例計算/)).toBeTruthy();
});

it('用量佔比依總表計算，可換期間與總表並列出沒有資料的表', async () => {
  server.use(
    http.get('*/api/meter-usages', () =>
      HttpResponse.json({
        items: [
          item('t', '總表', 200),
          item('a', '電表 A', 50),
          item('b', '電表 B', null),
        ],
      }),
    ),
    http.get('*/api/meter-comparisons/electric', () =>
      HttpResponse.json({ subjectIds: ['a', 'b'], totalId: 't' }),
    ),
    put('*/api/meter-comparisons/electric'),
  );
  open({ view: 'usage' });

  expect(await screen.findByText('佔比 · 總表 = 100%')).toBeTruthy();
  expect(screen.getByText('200 kWh')).toBeTruthy();
  expect(screen.getByText('沒有資料、未列入佔比：電表 B')).toBeTruthy();
  expect(screen.queryByRole('radio')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: '全不選' }));
  expect(screen.getByText('請勾選至少一個比較對象。')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '全選' }));
  fireEvent.change(screen.getByRole('combobox', { name: '圓餅總表（100%）' }), {
    target: { value: '' },
  });
  expect(
    await screen.findByText('未指定總表，看不出未勾選部分的用量。'),
  ).toBeTruthy();
});
