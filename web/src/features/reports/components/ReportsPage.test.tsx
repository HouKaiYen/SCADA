// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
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
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { sessionQuery, type Session } from '@/features/auth';
import { createQueryClient } from '@/shared/api';
import { dateKey } from '@/shared/lib';
import { ReportsPage } from './ReportsPage';

const at = (path: string) => new URL(path, window.location.href).href;
const now = new Date();
const requested: string[] = [];
const meter = (name: string, usage: number | null, partial = false) => ({
  id: name,
  name,
  usage,
  partial,
  peak: null,
});
const view = (period: string, date: string) => ({
  period,
  from: date,
  to: date,
  generatedAt: now.toISOString(),
  asOf: now.toISOString(),
  subsystems: null as string[] | null,
  usage: [
    {
      kind: 'electric',
      total: meter('大樓總電表', 1234.5),
      meters: [meter('一樓', 617.25, true), meter('二樓', null)],
      virtualMeters: [] as unknown[],
      details: [10],
    },
    {
      kind: 'water',
      total: null,
      meters: [],
      virtualMeters: [],
      details: [null],
    },
  ] as unknown[] | null,
  values: [] as unknown[],
  alarms: {
    total: 0,
    unacknowledged: 0,
    averageAckMinutes: null,
    levels: [{ level: '重大', count: 0 }],
    subsystems: [],
    top: [],
  },
  equipment: [
    {
      id: 'e1',
      name: 'AHU-01',
      subsystemId: 'hvac',
      operatingSeconds: 7200,
      overloadSeconds: 0,
      offlineSeconds: null,
    },
  ],
});
let patch: Partial<ReturnType<typeof view>> = {};
const server = setupServer(
  http.get(at('/api/reports/:period/:date'), ({ params }) => {
    const { period, date } = params as { period: string; date: string };
    requested.push(`${period}/${date}`);
    return HttpResponse.json({ ...view(period, date), ...patch });
  }),
  http.get(at('/api/tariff-settings/:kind'), () =>
    HttpResponse.json({
      revision: 0,
      billingId: null,
      effectiveBillingId: null,
      caliber: null,
      shownPlanIds: [],
    }),
  ),
  http.get(at('/api/site/configuration'), () =>
    HttpResponse.json({
      revision: 1,
      name: '示範大樓',
      pages: [],
      plans: [],
      subsystems: [{ id: 'hvac', enabled: true, pageIds: [] }],
    }),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.restoreAllMocks();
  requested.length = 0;
  patch = {};
});
afterAll(() => server.close());

const show = (session: Partial<Session> = {}) => {
  const client = createQueryClient();
  client.setQueryDefaults(sessionQuery.queryKey, { staleTime: Infinity });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'amy',
    viewableSubsystems: null,
    viewOnly: false,
    ...session,
  } as Session);
  return render(
    <QueryClientProvider client={client}>
      <ReportsPage />
    </QueryClientProvider>,
  );
};
const sheet = () => screen.findByRole('article', { name: '報表預覽' });
const button = (name: string) => screen.getByRole('button', { name });

it('預覽標示案場、期間、範圍、產生人與資料截至時間，可切換日月年', async () => {
  show();
  const preview = within(await sheet());
  expect(await preview.findByText(/示範大樓\s*月報/)).toBeTruthy();
  expect(preview.getByText('amy')).toBeTruthy();
  expect(preview.getByText('全部子系統')).toBeTruthy();
  expect(preview.getByText('資料截至')).toBeTruthy();
  expect(preview.queryByText('範例資料')).toBeNull();
  fireEvent.click(button('年報'));
  expect(await screen.findByText(/示範大樓\s*年報/)).toBeTruthy();
  expect(requested).toEqual([`month/${dateKey(now)}`, `year/${dateKey(now)}`]);
});

it('總計採總表，沒有讀值的表標示沒有資料並註明', async () => {
  show();
  const preview = within(await sheet());
  const row = (name: string) =>
    preview.getByRole('cell', { name }).closest('tr')!.textContent;
  expect(preview.getByText(/1,234\.5 kWh/)).toBeTruthy();
  expect(row('一樓（資料不完整）')).toContain('50.0%');
  expect(row('二樓')).toContain('沒有資料');
  expect(preview.getByText('總計未包含沒有資料的表：二樓')).toBeTruthy();
});

it('虛擬電表另列一區並註明不可相加，沒有虛擬電表時不顯示', async () => {
  const [electric, water] = view('month', dateKey(now)).usage as object[];
  patch = {
    usage: [
      {
        ...electric,
        virtualMeters: [
          {
            ...meter('空調', 308.625),
            peak: { at: now.toISOString(), kw: 42 },
          },
        ],
      },
      water,
    ],
  };
  show();
  const preview = within(await sheet());
  const table = preview
    .getByRole('columnheader', { name: '虛擬電表' })
    .closest('table')!;
  const row = within(table).getByRole('cell', { name: '空調' }).closest('tr')!;
  expect(row.textContent).toContain('空調308.6 kWh25.0%42.0 kW');
  expect(within(table).queryByRole('cell', { name: '一樓' })).toBeNull();
  expect(preview.getByText(/可屬於多個虛擬電表，各項不可相加/)).toBeTruthy();
  cleanup();
  patch = {};
  show();
  const plain = within(await sheet());
  expect(plain.queryByRole('columnheader', { name: '虛擬電表' })).toBeNull();
  expect(plain.queryByText(/各項不可相加/)).toBeNull();
});

it('沒有記錄中的數值與無法判斷的時數都說明，不顯示為 0', async () => {
  show();
  const preview = within(await sheet());
  expect(preview.getByText('這段期間沒有記錄中的數值。')).toBeTruthy();
  expect(preview.getByText('這段期間沒有警報。')).toBeTruthy();
  const row = preview.getByRole('cell', { name: 'AHU-01' }).closest('tr')!;
  expect(row.textContent).toBe('AHU-012.00.0沒有資料');
  expect(preview.getByText(/沒有資料：.*重新選擇點位/)).toBeTruthy();
});

it('只顯示勾選的項目，不重新讀取', async () => {
  show();
  const preview = within(await sheet());
  const heading = (name: string) =>
    preview.queryByRole('heading', { name, level: 3 });
  expect(heading('設備運轉')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: '設備運轉' }));
  expect(heading('設備運轉')).toBeNull();
  expect(heading('警報統計')).toBeTruthy();
  expect(requested).toHaveLength(1);
});

it('只能查看部分子系統時標示範圍，沒有用電用水', async () => {
  patch = { subsystems: ['hvac'], usage: null };
  show({ viewableSubsystems: ['hvac'] });
  const preview = within(await sheet());
  expect(preview.getByText('空調')).toBeTruthy();
  expect(screen.queryByRole('checkbox', { name: '用電用水' })).toBeNull();
  expect(preview.queryByRole('heading', { name: '用電用水' })).toBeNull();
});

it('讀取失敗時說明並可重試', async () => {
  server.use(
    http.get(at('/api/reports/:period/:date'), () =>
      HttpResponse.json({ message: '資料庫忙碌' }, { status: 503 }),
    ),
  );
  show();
  const retry = await screen.findByRole('button', { name: /重試|重新/ });
  server.resetHandlers();
  fireEvent.click(retry);
  expect(await sheet()).toBeTruthy();
});

it('列印呼叫瀏覽器；沒有勾選內容時不能匯出', async () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  show();
  await sheet();
  fireEvent.click(button('列印'));
  expect(print).toHaveBeenCalled();
  for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
  await waitFor(() =>
    expect(screen.getByText('請至少勾選一項內容。')).toBeTruthy(),
  );
  fireEvent.click(button('匯出'));
  expect(screen.queryByRole('menuitem', { name: /Excel/ })).toBeNull();
});
