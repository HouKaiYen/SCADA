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
import type { ComponentProps, ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { answerConfirm } from '@/shared/test';
import { grantsQuery, sessionQuery } from '@/features/auth';
import type { TrendChart } from '@/shared/charts';
import { LoadSheddingCard } from './LoadSheddingCard';
import { LoadSheddingSettings } from './LoadSheddingSettings';

// jsdom 沒有畫布：只看交給圖表的資料
const charts = vi.hoisted(() => ({ last: undefined as unknown }));
vi.mock('@/shared/charts', async (original) => ({
  ...(await original<object>()),
  TrendChart: (props: unknown) => {
    charts.last = props;
    return <div data-testid="chart" />;
  },
}));
const equipment = vi.hoisted(() => ({
  equipment: [
    { id: 'meter', name: '總電表', meter: { kind: 'electric' } },
    { id: 'ahu', name: '空調箱' },
    { id: 'pump', name: '泵浦' },
  ],
  points: [
    { id: 'p1', equipmentId: 'ahu', writable: true },
    { id: 'p2', equipmentId: 'pump', writable: true },
  ],
}));
vi.mock('@/features/equipment', async (original) => ({
  ...(await original<object>()),
  loadEquipmentData: () => equipment,
}));

const root = '*/api/energy/demand-shedding';
const stage = (deviceIds: string[], number: number) => ({
  deviceIds,
  switchPoints: [],
  estimatedKw: 30,
  alarmLevel: '一般',
  alarmText: `第 ${number} 階段已卸載`,
});
const settings = {
  revision: 4,
  enabled: true,
  stageCount: 2,
  sourceId: 'meter',
  contractKw: 500,
  thresholdKw: 450,
  delaySec: 60,
  restoreBelowKw: 400,
  restoreDelaySec: 300,
  sampleIntervalSec: 5,
  stages: [stage(['ahu'], 1), stage(['pump'], 2), stage([], 3)],
  needsReview: false,
};
const state = {
  enabled: true,
  demandKw: 460,
  stages: [
    { stage: 1, shedAt: '2026-12-25T06:00:00Z' },
    { stage: 2, shedAt: null },
  ],
  events: [
    {
      stage: 1,
      direction: 'shed',
      at: '2026-12-25T06:00:00Z',
      demandKw: 480,
      commands: [
        {
          equipmentId: 'ahu',
          equipmentName: '空調箱',
          result: 'failed',
          reason: '設備沒有接受命令（逾時）',
          feedback: null,
        },
      ],
    },
    {
      stage: 2,
      direction: 'end',
      at: '2026-12-25T05:00:00Z',
      demandKw: null,
      commands: [],
    },
  ],
};
const writes: { method: string; body: unknown }[] = [];
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
// 圖表展開時才下載；先載入一次，結果不受主機忙碌影響
beforeAll(async () => void (await import('./DemandTrend')), 30_000);
afterEach(() => {
  cleanup();
  writes.length = 0;
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

const respond = (saved: object = settings, now: object = state) =>
  server.use(
    http.get(`${root}/settings`, () => HttpResponse.json(saved)),
    http.get(`${root}/state`, () => HttpResponse.json(now)),
    http.get(`${root}/load-switches`, ({ request }) =>
      HttpResponse.json(
        new URL(request.url).searchParams.getAll('equipmentId').map((id) => ({
          equipmentId: id,
          name: id,
          pointId: id === 'pump' ? null : 'p1',
          isOn: true,
          points:
            id === 'pump'
              ? [
                  { pointId: 'p2', name: '啟停一' },
                  { pointId: 'p3', name: '啟停二' },
                ]
              : [{ pointId: 'p1', name: '啟停' }],
        })),
      ),
    ),
    http.get('*/api/virtual-meters', () => HttpResponse.json([])),
    http.get('*/api/meter-card-orders/:kind', () =>
      HttpResponse.json({ revision: 0, equipmentIds: [] }),
    ),
    http.get('*/api/meters/meter/history', () =>
      HttpResponse.json({
        series: [
          {
            measure: 'power',
            points: [
              { at: '2026-12-25T05:59:00Z', value: 455 },
              { at: '2026-12-25T06:00:00Z', value: 480 },
              { at: '2026-12-25T06:01:00Z', value: null },
            ],
          },
        ],
      }),
    ),
    ...(['put', 'patch'] as const).map((method) =>
      http[method](`${root}/settings`, async ({ request }) => {
        const body = (await request.json()) as object;
        writes.push({ method, body });
        return HttpResponse.json({ ...settings, ...body, revision: 5 });
      }),
    ),
  );

function open(children: ReactNode, session: object = {}, grants: object = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'op',
    viewableSubsystems: null,
    ...session,
  } as never);
  client.setQueryData(grantsQuery.queryKey, grants as never);
  render(<QueryClientProvider client={client}>{children}</QueryClientProvider>);
}

it('卡片顯示實際需量、已卸載的階段與沒有成功的設備', async () => {
  respond();
  open(<LoadSheddingCard />);
  expect(await screen.findByText('卸載中')).toBeTruthy();
  expect(screen.getByText('460')).toBeTruthy();
  expect(screen.queryByText(/示範/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '展開' }));

  const shed = screen.getByRole('row', { name: /第 1 階段/ });
  expect(within(shed).getByText(/^已卸載（/)).toBeTruthy();
  expect(within(shed).getByText('一般')).toBeTruthy();
  expect(within(shed).getByText(/第 1 階段已卸載/)).toBeTruthy();
  expect(screen.getByText(/空調箱：設備沒有接受命令（逾時）/)).toBeTruthy();
  expect(screen.getByText('結束第 2 階段')).toBeTruthy();

  await screen.findByTestId('chart');
  const [series] = (charts.last as ComponentProps<typeof TrendChart>).series;
  expect(series.points.map(({ value }) => value)).toEqual([455, 480, null]);
  expect(series.references?.map(({ value }) => value)).toEqual([500, 450, 400]);
  // 超出圖表時間範圍的事件不標示
  expect(series.events?.map(({ label }) => label)).toEqual(['卸載第 1 階段']);
});

it('讀不到需量時說明，不顯示 0', async () => {
  respond(settings, { ...state, demandKw: null });
  open(<LoadSheddingCard />);
  expect(await screen.findByText('讀不到需量')).toBeTruthy();
});

it('未啟用時說明設定位置；不登入的訪客不顯示卡片', async () => {
  respond({ ...settings, enabled: false }, { ...state, enabled: false });
  open(<LoadSheddingCard />);
  expect(await screen.findByText('未啟用')).toBeTruthy();
  cleanup();
  open(<LoadSheddingCard />, { visitor: true });
  expect(screen.queryByText('需量卸載')).toBeNull();
});

it('有開關權限的帳號可停用，沒有權限時看不到按鈕', async () => {
  respond();
  open(<LoadSheddingCard />);
  await screen.findByText('卸載中');
  expect(screen.queryByRole('button', { name: '停用' })).toBeNull();
  cleanup();

  open(<LoadSheddingCard />, {}, { switches: ['loadSheddingSwitch'] });
  fireEvent.click(await screen.findByRole('button', { name: '停用' }));
  expect(await answerConfirm(true)).toContain('需由人員自行開啟');
  await waitFor(() =>
    expect(writes).toEqual([
      { method: 'patch', body: { revision: 4, enabled: false } },
    ]),
  );
});

it('有多個啟停點的設備要先指定才能儲存', async () => {
  respond();
  open(<LoadSheddingSettings virtuals={[]} />);
  const choose = await screen.findByLabelText('泵浦的啟停點');
  expect(screen.getByText('第 2 階段：請指定「泵浦」的啟停點。')).toBeTruthy();
  const save = screen.getByRole<HTMLButtonElement>('button', {
    name: '儲存',
  });
  expect(save.disabled).toBe(true);

  fireEvent.change(choose, { target: { value: 'p3' } });
  await waitFor(() => expect(save.disabled).toBe(false));
  fireEvent.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0].body).toMatchObject({
    revision: 4,
    enabled: true,
    stageCount: 2,
    sourceId: 'meter',
    contractKw: 500,
    stages: [
      { deviceIds: ['ahu'], switchPoints: [] },
      {
        deviceIds: ['pump'],
        switchPoints: [{ equipmentId: 'pump', pointId: 'p3' }],
      },
      { deviceIds: [] },
    ],
  });
});

it('修改設定後提示未儲存，減少階段列出移除內容，可還原', async () => {
  respond({
    ...settings,
    stageCount: 3,
    stages: [stage(['ahu'], 1), stage([], 2), stage(['pump'], 3)],
  });
  open(
    <LoadSheddingSettings virtuals={[{ id: 'v', name: '合計' } as never]} />,
  );
  const restore = await screen.findByRole<HTMLButtonElement>('button', {
    name: '還原',
  });
  expect(restore.disabled).toBe(true);
  expect(screen.getByRole('option', { name: '合計（虛擬電表）' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '2 階段' }));
  expect(
    screen.getByText(/還有 [0-9]+ 個問題待處理|有未儲存的變更/),
  ).toBeTruthy();
  expect(screen.getByText(/儲存後將移除第 3 階段/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/卸載門檻/), {
    target: { value: '440' },
  });
  fireEvent.change(screen.getByLabelText('第 1 階段警報文字'), {
    target: { value: '改過' },
  });
  expect(screen.getByLabelText(/卸載門檻/)).toHaveProperty('value', '440');
  expect(screen.getByLabelText('第 1 階段警報文字')).toHaveProperty(
    'value',
    '改過',
  );

  fireEvent.click(restore);
  expect(screen.queryByText('有未儲存的變更。')).toBeNull();
  expect(screen.getByLabelText(/卸載門檻/)).toHaveProperty('value', '450');
  expect(screen.getByLabelText('第 3 階段警報文字')).toBeTruthy();
});

it('可移除與加入階段的設備', async () => {
  respond();
  open(<LoadSheddingSettings virtuals={[]} />);
  fireEvent.click(
    await screen.findByRole('button', { name: '從第 1 階段移除空調箱' }),
  );
  expect(
    screen.queryByRole('button', { name: '從第 1 階段移除空調箱' }),
  ).toBeNull();

  const add = screen.getByLabelText('第 2 階段加入設備');
  expect(within(add).getByRole('option', { name: '空調箱' })).toBeTruthy();
  fireEvent.change(add, { target: { value: 'ahu' } });
  expect(
    screen.getByRole('button', { name: '從第 2 階段移除空調箱' }),
  ).toBeTruthy();
  expect(
    within(screen.getByLabelText('第 1 階段加入設備')).getByRole('option', {
      name: '空調箱 目前在第 2 階段',
    }),
  ).toBeTruthy();
});
