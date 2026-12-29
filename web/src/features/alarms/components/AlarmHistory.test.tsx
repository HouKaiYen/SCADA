// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { createQueryClient } from '@/shared/api';
import { captureDownloads } from '@/shared/test';
import { refreshAlarms } from '../api/alarm-queries';
import { AlarmHistory } from './AlarmHistory';

vi.mock('@/features/equipment', async (original) => ({
  ...(await original<object>()),
  siteInfo: () => ({
    enabledSubsystems: [
      { id: 'hvac', name: '空調' },
      { id: 'fire', name: '消防' },
    ],
  }),
  loadEquipmentData: () => ({
    equipment: [
      { id: 'e1', name: 'AHU-01', subsystemId: 'hvac' },
      { id: 'e2', name: '受信總機', subsystemId: 'fire' },
    ],
    points: [
      { id: 'p1', equipmentId: 'e1', pointName: '送風溫度', unit: '°C' },
      { id: 'p2', equipmentId: 'e2', pointName: '火警' },
    ],
  }),
}));

const entry = (index: number) => ({
  id: `a${index}`,
  name: `警報 ${index}`,
  category: 'hvac',
  level: '一般',
  alarmText: null,
  subsystemId: 'hvac',
  subsystemName: '空調',
  pageName: '3F',
  equipmentName: 'AHU-01',
  raisedAt: '2026-12-24T01:00:00Z',
  recoveredAt: null,
  acknowledgedAt: null,
  acknowledgedBy: null,
  href: null,
});

const requests: URLSearchParams[] = [];
const recorded: unknown[] = [];
/** 只有第一筆有觸發點位，供匯出檢查 */
const triggered = {
  pointId: 'p1',
  pointName: '送風溫度',
  stateText: '過高',
  triggerValue: 31.5,
  recoveredAt: '2026-12-24T02:00:00Z',
  acknowledgedAt: '2026-12-24T03:00:00Z',
  acknowledgedBy: '王小明',
  rule: '高溫停機',
};
let total = 3;
/** 開啟頁面後新發生的警報數，排在最前面 */
let added = 0;
const server = setupServer(
  http.get('*/api/alarms', ({ request }) => {
    const query = new URL(request.url).searchParams;
    requests.push(query);
    const offset = Number(query.get('offset') ?? 0);
    const count = Math.min(Number(query.get('limit')), total + added - offset);
    return HttpResponse.json(
      Array.from({ length: Math.max(0, count) }, (_, i) => ({
        ...entry(offset + i - added),
        ...(offset + i === added && triggered),
      })),
    );
  }),
  http.post('*/api/exports', async ({ request }) => {
    recorded.push(await request.json());
    return new HttpResponse(null, { status: 204 });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  requests.length = 0;
  recorded.length = 0;
  total = 3;
  added = 0;
});
afterAll(() => server.close());

function open(session: object = {}) {
  const client = createQueryClient();
  client.setQueryData(sessionQuery.queryKey, {
    username: 'op',
    viewOnly: false,
    ...session,
  } as never);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AlarmHistory />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}
const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const exportAs = (format: string) => {
  fireEvent.click(screen.getByRole('button', { name: '匯出' }));
  fireEvent.click(screen.getByRole('menuitem', { name: new RegExp(format) }));
};
const options = (label: string) =>
  [...screen.getByLabelText<HTMLSelectElement>(label).options].map(
    ({ text }) => text,
  );
const last = () => Object.fromEntries(requests.at(-1)!);

it('依時間、等級、子系統、設備與點位查詢，並以相同條件匯出', async () => {
  open();
  await screen.findByText('共 3 筆');

  choose('子系統', 'hvac');
  expect(options('設備')).toEqual(['全部', 'AHU-01']);
  choose('設備', 'e1');
  expect(options('點位')).toEqual(['全部', '送風溫度']);
  choose('點位', 'p1');
  choose('等級', '重大');
  choose('從', '2026-12-01');
  choose('到', '2026-12-02');

  const expected = {
    level: '重大',
    subsystem: 'hvac',
    equipmentId: 'e1',
    pointId: 'p1',
    from: new Date(2026, 11, 1).toISOString(),
    to: new Date(2026, 11, 3).toISOString(),
  };
  await vi.waitFor(() => expect(last()).toMatchObject(expected));
  await screen.findByText('共 3 筆');
  const downloads = captureDownloads();
  requests.length = 0;
  exportAs('CSV');
  await vi.waitFor(() => expect(downloads).toHaveLength(1));
  expect(Object.fromEntries(requests[0]!)).toEqual({
    ...expected,
    state: 'all',
    limit: '1000',
    offset: '0',
  });

  // 換子系統時，不屬於它的設備與點位條件一併清除
  choose('子系統', 'fire');
  await vi.waitFor(() => expect(last()).not.toHaveProperty('equipmentId'));
  expect(last()).not.toHaveProperty('pointId');

  fireEvent.click(screen.getByRole('button', { name: '清除條件' }));
  await vi.waitFor(() => expect(last()).not.toHaveProperty('level'));
});

it('匯出目前條件的全部警報，欄位與文字同畫面，數值附單位', async () => {
  total = 1002;
  open();
  await screen.findByText('已列出 100 筆，還有更早的警報');
  const downloads = captureDownloads();
  requests.length = 0;
  const before = Date.now();
  exportAs('CSV');
  await vi.waitFor(() => expect(downloads).toHaveLength(1));

  const lines = (await downloads[0]!.blob.text()).split('\r\n').slice(0, -1);
  expect(lines).toHaveLength(1 + 1002);
  expect(lines[0]).toBe(
    '發生時間,等級,警報,子系統,頁面,設備,點位,觸發狀態,觸發值,單位,狀態,復歸時間,確認時間,確認人,連動規則',
  );
  expect(lines[1]).toBe(
    '2026-12-24 09:00:00,一般,警報 0,空調,3F,AHU-01,送風溫度,過高,31.5,°C,已復歸・已確認,2026-12-24 10:00:00,2026-12-24 11:00:00,王小明,高溫停機',
  );
  expect(lines[2]).toBe(
    '2026-12-24 09:00:00,一般,警報 1,空調,3F,AHU-01,,,,,尚未確認,,,,',
  );
  expect(requests.map((query) => query.get('offset'))).toEqual(['0', '1000']);
  for (const query of requests)
    expect(Date.parse(query.get('to')!)).toBeGreaterThanOrEqual(before);
  expect(recorded).toEqual([
    { content: 'alarm-history', format: 'csv', rows: 1002 },
  ]);
});

it('由連動觸發的警報標示規則名稱', async () => {
  open();

  expect(await screen.findByText('由連動觸發：高溫停機')).toBeTruthy();
});

it('超過 100 筆時可以再載入較早的警報', async () => {
  total = 130;
  open();
  await screen.findByText('已列出 100 筆，還有更早的警報');
  fireEvent.click(screen.getByRole('button', { name: '載入更早的警報' }));
  await screen.findByText('共 130 筆');
  expect(last()).toMatchObject({ offset: '100' });
});

it('沒有符合條件的警報時說明，匯出停用', async () => {
  total = 0;
  open();
  await screen.findByText('沒有符合條件的警報。');
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: '匯出' }).disabled,
  ).toBe(true);
  expect(screen.getByText('沒有可匯出的紀錄')).toBeTruthy();
});

it('僅供查看時匯出提示重新登入，不讀取也不下載', async () => {
  open({ viewOnly: true });
  await screen.findByText('共 3 筆');
  const downloads = captureDownloads();
  requests.length = 0;
  exportAs('Excel');
  expect(screen.getByRole('alert').textContent).toContain('登入已到期');
  expect(screen.getByRole('link', { name: '重新登入' })).toBeTruthy();
  expect(requests).toEqual([]);
  expect(recorded).toEqual([]);
  expect(downloads).toEqual([]);
});

const loadEarlier = async () => {
  await screen.findByText('已列出 100 筆，還有更早的警報');
  fireEvent.click(screen.getByRole('button', { name: '載入更早的警報' }));
};

it('只有第一頁時，新警報到達會更新清單', async () => {
  const client = open();
  await screen.findByText('共 3 筆');
  added = 1;
  await act(() => refreshAlarms(client));

  expect(await screen.findByText('共 4 筆')).toBeTruthy();
  expect(screen.getByText('警報 -1')).toBeTruthy();
});

it('載入較早的警報後，新警報到達不重抓每一頁；可回到最新並恢復更新', async () => {
  total = 130;
  const client = open();
  await loadEarlier();
  await screen.findByText(/^共 130 筆/);
  const before = requests.length;
  added = 1;
  await act(() => refreshAlarms(client));
  expect(requests).toHaveLength(before);

  fireEvent.click(screen.getByRole('button', { name: '回到最新' }));
  expect(await screen.findByText('警報 -1')).toBeTruthy();
  expect(requests).toHaveLength(before + 1);
  expect(screen.queryByRole('button', { name: '回到最新' })).toBeNull();
});

it('翻頁期間有新警報時，較早的一頁不重複也不漏列', async () => {
  total = 130;
  open();
  await screen.findByText('已列出 100 筆，還有更早的警報');
  added = 2;
  await loadEarlier();

  await screen.findByText(/^共 130 筆/);
  const names = screen
    .getAllByRole('listitem')
    .map((item) => /警報 \d+/.exec(item.textContent ?? '')?.[0]);
  expect(names).toEqual(Array.from({ length: 130 }, (_, i) => `警報 ${i}`));
});
