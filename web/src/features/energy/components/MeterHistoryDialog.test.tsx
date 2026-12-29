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
import { delay, http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ComponentProps } from 'react';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { TrendChart } from '@/shared/charts';
import { MeterHistoryDialog } from './MeterHistoryDialog';

// jsdom 沒有畫布：只看交給圖表的資料
const charts = vi.hoisted(() => ({ props: [] as unknown[] }));
vi.mock('@/shared/charts', async (original) => ({
  ...(await original<object>()),
  TrendChart: (props: unknown) => {
    charts.props.push(props);
    return <div data-testid="chart" />;
  },
}));
const chart = () => charts.props.at(-1) as ComponentProps<typeof TrendChart>;

const requests: string[] = [];
const history = (path: string) =>
  http.get(path, ({ request }) => {
    const url = new URL(request.url);
    requests.push(url.pathname + url.search);
    return HttpResponse.json({
      from: '2026-12-25T00:00:00Z',
      to: '2026-12-25T02:00:00Z',
      step: 3600,
      series: url.searchParams.getAll('measure').map((measure) => ({
        measure,
        unit: 'kW',
        points: [
          { at: '2026-12-25T00:00:00Z', value: null },
          { at: '2026-12-25T01:00:00Z', value: 42.5 },
        ],
      })),
    });
  });
const server = setupServer();
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
  // jsdom 沒有實作對話框的開啟
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  requests.length = 0;
  charts.props.length = 0;
});
afterAll(() => server.close());

const open = (virtual = false) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MeterHistoryDialog
        kind="electric"
        id="m1"
        virtual={virtual}
        name="電表 1"
        place=""
        onClose={vi.fn()}
      />
    </QueryClientProvider>,
  );

it('預設讀取近 24 小時的功率，沒有資料的區間留空', async () => {
  server.use(history('*/api/meters/m1/history'));
  open();
  await screen.findByTestId('chart');
  expect(requests).toEqual(['/api/meters/m1/history?range=day&measure=power']);
  expect(chart().timeStep).toBe(3_600_000);
  expect(chart().historyNavigation).toBe(true);
  expect(chart().series).toMatchObject([
    {
      id: 'power',
      unit: 'kW',
      connect: true,
      markers: true,
      points: [
        { time: Date.parse('2026-12-25T00:00:00Z'), value: null },
        { time: Date.parse('2026-12-25T01:00:00Z'), value: 42.5 },
      ],
    },
  ]);
  expect(screen.queryByText(/示範/)).toBeNull();
});

it('檢視範圍早於已讀取的資料時補讀並接在前面，按自動後還原', async () => {
  const hour = 3_600_000;
  const first = Math.floor(Date.now() / hour) * hour - hour;
  server.use(
    http.get('*/api/meters/m1/history', ({ request }) => {
      const query = new URL(request.url).searchParams;
      requests.push(request.url);
      const from = query.get('from');
      const start = from ? Math.ceil(Date.parse(from) / hour) * hour : first;
      const end = from ? Date.parse(query.get('to')!) : first + 2 * hour;
      const points = [];
      for (let time = start; time < end; time += hour)
        points.push({
          at: new Date(time).toISOString(),
          value: from ? 1 : 42,
        });
      return HttpResponse.json({
        step: 3600,
        refreshSec: 10,
        series: [{ measure: 'power', unit: 'kW', points }],
      });
    }),
  );
  open();
  await screen.findByTestId('chart');
  const points = () => chart().series[0].points;
  expect(points()).toHaveLength(2);

  act(() =>
    chart().onRangeChange!({ min: first - 3 * hour, max: first - hour }),
  );
  await waitFor(() => expect(points().length).toBeGreaterThan(4));
  const query = new URL(requests.find((url) => url.includes('from='))!)
    .searchParams;
  expect(query.get('step')).toBe('3600');
  expect(query.getAll('measure')).toEqual(['power']);
  expect(Date.parse(query.get('from')!)).toBeLessThanOrEqual(first - 3 * hour);
  const times = points().map(({ time }) => time);
  expect(times).toEqual([...new Set(times)].sort((a, b) => a - b));
  expect(points().at(-1)).toEqual({ time: first + hour, value: 42 });
  expect(points().find(({ time }) => time === first - hour)?.value).toBe(1);

  act(() => chart().onRangeChange!(undefined));
  await waitFor(() => expect(points()).toHaveLength(2));
});

it('補讀更早的資料失敗時說明並可重試，原本的圖保留', async () => {
  let failing = true;
  const first = Date.parse('2026-12-25T00:00:00Z');
  server.use(
    http.get('*/api/meters/m1/history', ({ request }) => {
      const older = request.url.includes('from=');
      if (older && failing) return new HttpResponse(null, { status: 500 });
      return HttpResponse.json({
        step: 3600,
        refreshSec: 10,
        series: [
          {
            measure: 'power',
            unit: 'kW',
            points: [
              {
                at: new Date(first - (older ? 3_600_000 : 0)).toISOString(),
                value: 5,
              },
            ],
          },
        ],
      });
    }),
  );
  open();
  await screen.findByTestId('chart');
  act(() =>
    chart().onRangeChange!({ min: first - 7_200_000, max: first - 1000 }),
  );
  expect(await screen.findByText(/更早的資料讀取失敗/)).toBeTruthy();
  expect(screen.getByTestId('chart')).toBeTruthy();
  failing = false;
  fireEvent.click(screen.getByRole('button', { name: '重試' }));
  await waitFor(() => expect(chart().series[0].points).toHaveLength(2));
  expect(screen.queryByText(/更早的資料讀取失敗/)).toBeNull();
});

it('依回應的儲存週期重新讀取', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    server.use(
      http.get('*/api/meters/m1/history', ({ request }) => {
        requests.push(request.url);
        return HttpResponse.json({ refreshSec: 30, series: [] });
      }),
    );
    open();
    await waitFor(() => expect(requests).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(requests).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(12_000);
    await waitFor(() => expect(requests).toHaveLength(2));
  } finally {
    vi.useRealTimers();
  }
});

it('可選資料間隔，比儲存週期細的停用，換範圍回到自動', async () => {
  server.use(
    http.get('*/api/meters/m1/history', async ({ request }) => {
      const url = new URL(request.url);
      requests.push(url.pathname + url.search);
      if (url.searchParams.has('step')) await delay(100);
      return HttpResponse.json({
        step: Number(url.searchParams.get('step') ?? 900),
        refreshSec: 900,
        series: [{ measure: 'power', points: [] }],
      });
    }),
  );
  open();
  await screen.findByRole('option', { name: '自動（15 分鐘）' });
  const select = screen.getByLabelText<HTMLSelectElement>('資料間隔');
  expect(
    [...select.options].map((option) => [option.value, option.disabled]),
  ).toEqual([
    ['auto', false],
    ['10', true],
    ['60', true],
    ['300', true],
    ['900', false],
    ['3600', false],
  ]);

  fireEvent.change(select, { target: { value: '3600' } });
  expect(screen.queryByTestId('chart')).toBeNull();
  expect(screen.getByRole('status').textContent).toContain('正在讀取歷史趨勢');
  await waitFor(() =>
    expect(requests.at(-1)).toBe(
      '/api/meters/m1/history?range=day&step=3600&measure=power',
    ),
  );
  await screen.findByTestId('chart');
  expect(chart().timeStep).toBe(3_600_000);
  fireEvent.change(screen.getByLabelText('時間範圍'), {
    target: { value: 'week' },
  });
  await waitFor(() =>
    expect(requests.at(-1)).toBe(
      '/api/meters/m1/history?range=week&measure=power',
    ),
  );
  expect(select.value).toBe('auto');
});

it('加選數據與切換範圍時重新讀取', async () => {
  server.use(history('*/api/meters/m1/history'));
  open();
  await screen.findByTestId('chart');
  fireEvent.click(screen.getByRole('checkbox', { name: /電壓/ }));
  await waitFor(() =>
    expect(chart().series.map(({ id }) => id)).toEqual(['voltage', 'power']),
  );
  fireEvent.change(screen.getByLabelText('時間範圍'), {
    target: { value: 'week' },
  });
  await waitFor(() =>
    expect(requests.at(-1)).toBe(
      '/api/meters/m1/history?range=week&measure=voltage&measure=power',
    ),
  );
});

it.each([
  ['15m', '近 15 分鐘', 10, '10 秒'],
  ['1h', '近 1 小時', 60, '1 分鐘'],
  ['6h', '近 6 小時', 300, '5 分鐘'],
])('可選短時間範圍 %s', async (range, title, step, interval) => {
  server.use(
    http.get('*/api/meters/m1/history', ({ request }) => {
      const url = new URL(request.url);
      requests.push(url.pathname + url.search);
      return HttpResponse.json({
        step: url.searchParams.get('range') === range ? step : 300,
        refreshSec: 10,
        series: [{ measure: 'power', points: [] }],
      });
    }),
  );
  open();
  await screen.findByTestId('chart');
  expect(screen.getByRole('option', { name: title })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('時間範圍'), {
    target: { value: range },
  });
  await screen.findByRole('option', { name: `自動（${interval}）` });
  expect(requests.at(-1)).toBe(
    `/api/meters/m1/history?range=${range}&measure=power`,
  );
  expect(chart().timeStep).toBe(step * 1000);
});

it('虛擬電表讀取虛擬電表的歷史', async () => {
  server.use(history('*/api/virtual-meters/m1/history'));
  open(true);
  await screen.findByTestId('chart');
  expect(requests[0]).toMatch(/^\/api\/virtual-meters\/m1\/history/);
});

it('讀取失敗時說明並可重試；整段沒有資料時說明', async () => {
  server.use(
    http.get(
      '*/api/meters/m1/history',
      () => new HttpResponse(null, { status: 500 }),
    ),
  );
  open();
  const retry = await screen.findByRole('button', { name: /重/ });
  server.use(
    http.get('*/api/meters/m1/history', () =>
      HttpResponse.json({
        series: [
          {
            measure: 'power',
            points: [{ at: '2026-12-25T00:00:00Z', value: null }],
          },
        ],
      }),
    ),
  );
  fireEvent.click(retry);
  expect(await screen.findByText(/沒有保存的資料/)).toBeTruthy();
});
