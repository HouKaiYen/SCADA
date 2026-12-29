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
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { sessionQuery } from '@/features/auth';
import { builtPlans, builtVersion } from '../model/rate-fixtures';
import { EnergyAnalysis } from './EnergyAnalysis';

// jsdom 沒有畫布
vi.mock('@/shared/charts', async (original) => ({
  ...(await original<object>()),
  CompareBars: ({ label }: { label: string }) => <div>圖：{label}</div>,
  TrendChart: ({ series }: { series: readonly { label: string }[] }) => (
    <div>走勢：{series.map(({ label }) => label).join('、')}</div>
  ),
  SharePie: ({ label }: { label: string }) => <div>圖：{label}</div>,
}));

const item = (id: string, name: string, usage: number | null) => ({
  id,
  name,
  virtual: false,
  live: 1,
  usage,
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
/** 右側上方重點數字的內容 */
const tile = (label: string) =>
  screen
    .getByText(label, { selector: 'dt' })
    .nextElementSibling?.textContent.replace(/\s/g, ' ');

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

const comparison = (subjectIds: string[] | null) =>
  http.get('*/api/meter-comparisons/electric', () =>
    HttpResponse.json({ subjectIds, totalId: null }),
  );
const tariffReads = () => [
  ratePlans(),
  http.get('*/api/tariff-settings/electric', () =>
    HttpResponse.json(tariff(null)),
  ),
  http.get('*/api/energy/demand-shedding/settings', () =>
    HttpResponse.json({ contractKw: 250 }),
  ),
];
/** 每段每天固定用量：主要區間 a=12、b=6，其他區間 a=10、b 沒有資料。 */
const periods = (asked: string[]) =>
  http.get('*/api/meter-period-usages', ({ request }) => {
    const query = new URL(request.url).searchParams;
    const [from, to] = [query.get('from')!, query.get('to')!];
    asked.push(`${from}~${to}`);
    const length = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
    const main = from.startsWith('2026-12');
    return HttpResponse.json({
      from,
      to,
      items: query.getAll('id').map((id) => {
        const value = id === 'a' ? (main ? 12 : 10) : main ? 6 : null;
        return {
          id,
          total: value === null ? null : value * length,
          partial: value === null,
          days: Array.from({ length }, () => value),
          hours: Array.from({ length: 24 }, () => value),
        };
      }),
    });
  });

describe('用量比較', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 26, 9) });
  });
  afterEach(() => vi.useRealTimers());

  const meters = http.get('*/api/meter-usages', () =>
    HttpResponse.json({
      items: [item('a', '總表', 100), item('b', '空調', null)],
    }),
  );
  const months = http.get('*/api/billing-usages/electric', ({ request }) => {
    const query = new URL(request.url).searchParams;
    const month = query.get('month') ?? '2026-12';
    const other = query.get('meterId') === 'b';
    return HttpResponse.json({
      billingId: other ? 'b' : 'a',
      name: other ? '空調' : '總表',
      virtual: false,
      from: `${month}-01T00:00:00+08:00`,
      to: `${month}-28T00:00:00+08:00`,
      hours:
        month === '2026-10'
          ? [{ at: `${month}-02T01:00:00+08:00`, usage: null, maxKw: null }]
          : [
              {
                at: `${month}-02T01:00:00+08:00`,
                usage: other ? 40 : 100,
                maxKw: null,
              },
              { at: `${month}-26T01:00:00+08:00`, usage: 900, maxKw: null },
            ],
      maxDemand: null,
    });
  });

  it('預設本月跟上個月，勾選的表各自列出用量與增減，勾選存到帳號', async () => {
    const asked: string[] = [];
    server.use(
      meters,
      comparison(null),
      periods(asked),
      months,
      ...tariffReads(),
      put('*/api/meter-comparisons/electric'),
    );
    open({});
    const table = await screen.findByRole('table', { name: '各表用量比較' });
    const row = (name: RegExp) => within(table).getByRole('row', { name });
    await waitFor(() => expect(row(/總表/).textContent).toContain('▲ 20.0%'));
    expect(asked.sort()).toEqual([
      '2026-11-01~2026-11-25',
      '2026-12-01~2026-12-25',
    ]);
    expect(row(/總表/).textContent).toContain('300 kWh');
    // 上個月沒有資料：不當成 0，也不算增減
    expect(row(/空調/).textContent).toContain('無資料');
    expect(row(/空調/).textContent).not.toContain('▲');

    fireEvent.click(screen.getByRole('checkbox', { name: /空調/ }));
    await waitFor(() =>
      expect(puts[0]?.body).toEqual({ subjectIds: ['a'], totalId: null }),
    );
  });

  it('一鍵改跟去年同月比，也能再加一段', async () => {
    const asked: string[] = [];
    server.use(
      meters,
      comparison(['a']),
      periods(asked),
      months,
      ...tariffReads(),
    );
    open({});
    fireEvent.click(
      await screen.findByRole('button', { name: '本月跟去年同月' }),
    );
    await waitFor(() => expect(asked).toContain('2025-12-01~2025-12-25'));
    fireEvent.click(screen.getByRole('button', { name: /自選日期/ }));
    expect(screen.getByLabelText('第 3 段開始日期')).toBeTruthy();
  });

  it('月份費用取相同天數；沒有保存用量的月份顯示無資料', async () => {
    server.use(
      meters,
      comparison(['a']),
      periods([]),
      months,
      ...tariffReads(),
    );
    open({});
    fireEvent.click(await screen.findByRole('button', { name: '電費' }));
    const costs = await screen.findByRole('table', { name: '電費月份比較' });
    // 26 日的 900 度還沒過完，不計入
    const amounts = within(within(costs).getByRole('row', { name: /用量/ }))
      .getAllByRole('cell')
      .map(({ textContent }) => textContent);
    expect(amounts.slice(1)).toEqual(['100', '100', '0', '持平']);
    expect(screen.getByText(/只算 1 日到 25 日/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('計算費用的表'), {
      target: { value: 'b' },
    });
    expect(await screen.findByText(/假設單獨計費的試算/)).toBeTruthy();
    expect(
      within(screen.getByRole('table', { name: '電費月份比較' })).getAllByRole(
        'cell',
        { name: '40' },
      ),
    ).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('對照月份'), {
      target: { value: '2026-10' },
    });
    await waitFor(() =>
      expect(
        within(
          screen.getByRole('table', { name: '電費月份比較' }),
        ).getAllByText('無資料').length,
      ).toBeGreaterThan(0),
    );
  });
});

describe('用量分析自訂日期', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 26, 9) });
  });
  afterEach(() => vi.useRealTimers());

  it('合法日期以 from/to 查詢，日期顛倒時不送出查詢', async () => {
    const requests: string[] = [];
    server.use(
      http.get('*/api/meter-usages', ({ request }) => {
        requests.push(new URL(request.url).search);
        return HttpResponse.json({
          items: [item('a', '總表', 100), item('b', '空調', null)],
        });
      }),
      comparison(['a']),
    );
    open({ view: 'usage' });
    await screen.findByRole('checkbox', { name: /總表/ });
    requests.length = 0;

    fireEvent.change(screen.getByLabelText('期間'), {
      target: { value: 'custom' },
    });
    fireEvent.change(screen.getByLabelText('開始日期'), {
      target: { value: '2026-12-01' },
    });
    fireEvent.change(screen.getByLabelText('結束日期'), {
      target: { value: '2026-12-25' },
    });
    await waitFor(() =>
      expect(requests).toContain(
        '?kind=electric&from=2026-12-01&to=2026-12-25',
      ),
    );

    requests.length = 0;
    fireEvent.change(screen.getByLabelText('開始日期'), {
      target: { value: '2026-12-26' },
    });
    expect(screen.getByRole('alert').textContent).toContain(
      '開始日期不可晚於結束日期。',
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(requests).toEqual([]);
  });

  it('切回快捷期間後恢復快捷查詢', async () => {
    const requests: string[] = [];
    server.use(
      http.get('*/api/meter-usages', ({ request }) => {
        requests.push(new URL(request.url).search);
        return HttpResponse.json({
          items: [item('a', '總表', 100), item('b', '空調', null)],
        });
      }),
      comparison(['a']),
    );
    open({ view: 'usage' });
    await screen.findByRole('checkbox', { name: /總表/ });
    requests.length = 0;

    fireEvent.change(screen.getByLabelText('期間'), {
      target: { value: 'custom' },
    });
    fireEvent.change(screen.getByLabelText('開始日期'), {
      target: { value: '2026-12-01' },
    });
    fireEvent.change(screen.getByLabelText('結束日期'), {
      target: { value: '2026-12-25' },
    });
    await waitFor(() => expect(requests.length).toBe(1));

    fireEvent.change(screen.getByLabelText('期間'), {
      target: { value: 'week' },
    });
    await waitFor(() =>
      expect(requests).toContain('?kind=electric&range=week'),
    );
  });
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
  expect(tile('契約容量')).toBe('250 kW取自需量卸載');
  expect(tile('最高需量')).toBe('280 kW12/1 10:15');
  expect(screen.getByText(/1 小時沒有保存的用量/)).toBeTruthy();
  expect(screen.getAllByRole('row')).toHaveLength(2);
  // 超出 30 kW：25 kW 按 2 倍、5 kW 按 3 倍
  const row = screen.getByRole('row', { name: /高壓電力/ });
  expect(within(row).getByText('10,849')).toBeTruthy();
  expect(screen.getByText(/台電 2025\/10\/01 起實施的電價表/)).toBeTruthy();
  expect(screen.getByText(/未計功率因數調整/)).toBeTruthy();
  expect(screen.getByText('採用內建費率')).toBeTruthy();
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
  fireEvent.click(screen.getByRole('button', { name: '儲存' }));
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
    await screen.findByText('12/1～12/15 採用內建費率（15 天）'),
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

it('即時分析每 1 秒重新讀取目前值', async () => {
  let reads = 0;
  server.use(
    http.get('*/api/meter-usages', () => {
      reads += 1;
      return HttpResponse.json({ items: [item('a', '電表 A', 50)] });
    }),
    comparison(null),
  );
  open({ view: 'live' });

  expect((await screen.findAllByText(/每 1 秒更新/)).length).toBeGreaterThan(0);
  const first = reads;
  await waitFor(() => expect(reads).toBeGreaterThan(first), { timeout: 2_000 });
});

describe('查看其他月份', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 26, 9) });
  });
  afterEach(() => vi.useRealTimers());

  /** 每月 3 日 10 時用 100 度；2025-09 沒有資料。 */
  const monthly = (
    kind: string,
    asked: (string | null)[],
    held?: Promise<void>,
  ) =>
    http.get(`*/api/billing-usages/${kind}`, async ({ request }) => {
      const month = new URL(request.url).searchParams.get('month');
      asked.push(month);
      if (month) await held;
      const name = month ?? '2026-12';
      const [year, order] = name.split('-').map(Number);
      const at = new Date(year!, order! - 1, 3, 10).toISOString();
      const empty = name === '2025-09';
      return HttpResponse.json({
        billingId: 'a',
        name: '總表',
        to: month
          ? new Date(new Date(year!, order!, 1).getTime() - 1).toISOString()
          : new Date(2026, 11, 26, 9).toISOString(),
        hours: [{ at, usage: empty ? null : 100, maxKw: empty ? null : 90 }],
        maxDemand: empty ? null : { at, kw: 90 },
      });
    });
  const month = () =>
    screen
      .getByRole('button', { name: /^\d+ 年 \d+ 月$/, pressed: true })
      .getAttribute('aria-label');
  const select = (value: string) => {
    const [year, order] = value.split('-').map(Number);
    const shown = () =>
      Number.parseInt(screen.getByText(/^\d{4} 年$/).textContent!);
    while (shown() !== year)
      fireEvent.click(
        screen.getByRole('button', {
          name: shown() > year! ? '上一年' : '下一年',
        }),
      );
    fireEvent.click(
      screen.getByRole('button', { name: `${year} 年 ${order} 月` }),
    );
  };

  it('電費依選擇的月份以當月季節試算，可逐月切換並回到本月', async () => {
    const asked: (string | null)[] = [];
    server.use(subjects, ...tariffReads(), monthly('electric', asked));
    open({ view: 'cost' });
    expect(await screen.findByText('本月至今電費試算')).toBeTruthy();
    expect(month()).toBe('2026 年 12 月');
    expect(screen.getByRole('button', { name: '下個月' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(tile('季節')).toBe('非夏月');

    select('2026-07');
    expect(await screen.findByText('2026 年 7 月電費試算')).toBeTruthy();
    expect(tile('最高需量')).toBe('90 kW7/3 10:00');
    expect(tile('季節')).toBe('夏月');
    expect(tile('契約容量')).toBe('250 kW需量卸載目前的設定');
    // 週五 10 時為高壓二段式尖峰，夏月每度 6.75 元
    const row = screen.getByRole('row', { name: /高壓電力/ });
    expect(within(row).getByText('675')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '上個月' }));
    expect(await screen.findByText('2026 年 6 月電費試算')).toBeTruthy();
    select('2026-10');
    expect(await screen.findByText('2026 年 10 月電費試算')).toBeTruthy();
    expect(tile('季節')).toBe('表燈與低壓非夏月、高壓以上夏月轉非夏月');
    fireEvent.click(screen.getByRole('button', { name: '回到本月' }));
    expect(await screen.findByText('本月至今電費試算')).toBeTruthy();
    expect(asked).toEqual([null, '2026-07', '2026-06', '2026-10']);
  });

  it('讀取新月份時保留原本內容與月份標示，選擇的月份立即更新', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    server.use(subjects, ...tariffReads(), monthly('electric', [], held));
    open({ view: 'cost' });
    await screen.findByText('本月至今電費試算');
    select('2026-07');
    expect(month()).toBe('2026 年 7 月');
    const table = screen.getByRole('region', { name: '各方案電費' });
    expect(within(table).getByText('本月至今電費試算')).toBeTruthy();
    expect(table.closest('[aria-busy="true"]')).toBeTruthy();
    release();
    expect(await screen.findByText('2026 年 7 月電費試算')).toBeTruthy();
    expect(table.closest('[aria-busy="true"]')).toBeNull();
  });

  it('沒有資料的月份不顯示金額，尚未開始的月份不查詢', async () => {
    const asked: (string | null)[] = [];
    server.use(subjects, ...tariffReads(), monthly('electric', asked));
    open({ view: 'cost' });
    await screen.findByText('本月至今電費試算');
    expect(screen.getByRole('button', { name: '下一年' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(month()).toBe('2026 年 12 月');
    select('2025-09');
    expect(
      await screen.findByText('2025 年 9 月沒有保存的用量，無法試算。'),
    ).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText(/最高需量|0 度/)).toBeNull();
    expect(tile('2025 年 9 月用電')).toBe('沒有用量');
    expect(asked).toEqual([null, '2025-09']);
  });

  it('水費也可以選擇月份', async () => {
    server.use(
      subjects,
      ratePlans(),
      http.get('*/api/tariff-settings/water', () =>
        HttpResponse.json(tariff(50)),
      ),
      monthly('water', []),
    );
    open({ kind: 'water', view: 'cost' });
    await screen.findByText('本月至今水費試算');
    select('2026-07');
    expect(await screen.findByText('2026 年 7 月水費試算')).toBeTruthy();
    expect(tile('2026 年 7 月用水')).toBe('100 度（m³）');
  });
});
