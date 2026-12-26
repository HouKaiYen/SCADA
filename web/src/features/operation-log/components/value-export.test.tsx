// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { sessionQuery, type Session } from '@/features/auth';
import { createQueryClient } from '@/shared/api';
import { dayStart } from '@/shared/lib';
import { captureDownloads } from '@/shared/test';
import { recentDays } from '../model/value-records';
import { ValueRecords } from './ValueRecords';

// 圖表本身另有測試
vi.mock('@/shared/charts', () => ({ TrendChart: () => <div role="img" /> }));

const at = (path: string) => new URL(path, window.location.href).href;
const minute = 60_000;
/** 一小時前往回算，全部在「近 7 天」內 */
const latest = Math.floor(Date.now() / minute) * minute - 60 * minute;
const sample = (index: number) => ({
  sampledAt: new Date(latest - index * minute).toISOString(),
  value: index === 1 ? null : index / 10,
  quality: index === 1 ? 'communicationLost' : 'good',
});
const text = (time: number) =>
  new Date(time).toLocaleString('sv-SE').slice(0, 19);

/** 保存的筆數，新的在前 */
let saved = 0;
let asked: URLSearchParams[] = [];
let recorded: unknown[] = [];
let trend: object = {};
const server = setupServer(
  http.get(at('/api/recorded-points'), () =>
    HttpResponse.json([
      {
        id: 't1',
        name: '=送風溫度',
        unit: '°C',
        equipmentId: 'ahu',
        equipmentName: '空調箱',
        subsystemId: 'hvac',
        recording: true,
      },
    ]),
  ),
  http.get(at('/api/points/:id/history'), ({ request }) => {
    const query = new URL(request.url).searchParams;
    asked.push(query);
    const [from, before] = [query.get('from')!, query.get('before')!];
    // 與伺服器相同：起點不早於終點時拒絕
    if (Date.parse(from) >= Date.parse(before))
      return new HttpResponse(null, { status: 400 });
    return HttpResponse.json(
      Array.from({ length: saved }, (_, index) => sample(index))
        .filter(({ sampledAt }) => sampledAt < new Date(before).toISOString())
        .slice(0, Number(query.get('limit')))
        .reverse(),
    );
  }),
  http.get(at('/api/points/:id/trend'), () => HttpResponse.json(trend)),
  http.post(at('/api/exports'), async ({ request }) => {
    recorded.push(await request.json());
    return new HttpResponse(null, { status: 204 });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  [saved, asked, recorded] = [0, [], []];
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

function show() {
  const client = createQueryClient();
  client.setQueryData(sessionQuery.queryKey, { viewOnly: false } as Session);
  render(
    <QueryClientProvider client={client}>
      <ValueRecords />
    </QueryClientProvider>,
  );
}

const exportButton = () =>
  screen.findByRole<HTMLButtonElement>('button', { name: '匯出' });

/** 按匯出、選 CSV，回傳下載檔案的各列。 */
async function exportCsv() {
  const downloads = captureDownloads();
  const button = await exportButton();
  await waitFor(() => expect(button.disabled).toBe(false));
  asked = [];
  fireEvent.click(button);
  fireEvent.click(screen.getByRole('menuitem', { name: /CSV/ }));
  await waitFor(() => expect(downloads).toHaveLength(1));
  return (await downloads[0]!.blob.text()).split('\r\n').slice(0, -1);
}

it('數值清單匯出整段日期的紀錄，數字與單位分欄，不含按下之後的紀錄', async () => {
  saved = 2350;
  show();
  await screen.findByText('已列出 200 筆，還有更早的紀錄');
  const pressed = Date.now();
  const lines = await exportCsv();

  expect(lines[0]).toBe('時間,設備,點位,數值,單位,說明');
  expect(lines).toHaveLength(1 + 2350);
  expect(lines[1]).toBe(`${text(latest)},空調箱,'=送風溫度,0,°C,`);
  expect(lines[2]).toBe(
    `${text(latest - minute)},空調箱,'=送風溫度,,°C,通訊中斷`,
  );
  expect(lines[2350]).toContain(',234.9,°C,');
  const first = Date.parse(asked[0]!.get('before')!);
  expect(first).toBeGreaterThanOrEqual(pressed);
  expect(first).toBeLessThanOrEqual(Date.now());
  expect(recorded).toEqual([
    { content: 'value-records', format: 'csv', rows: 2350 },
  ]);
});

it('最舊一筆剛好在起日零點且取滿一批時，不再往前查', async () => {
  saved = 1000;
  const start = dayStart(recentDays(7).from);
  server.use(
    http.get(at('/api/points/:id/history'), ({ request }) => {
      asked.push(new URL(request.url).searchParams);
      return asked.at(-1)!.get('before') === start
        ? new HttpResponse(null, { status: 400 })
        : HttpResponse.json(
            Array.from(
              { length: Number(asked.at(-1)!.get('limit')) },
              (_, index) => ({
                sampledAt: new Date(
                  Date.parse(start) + index * minute,
                ).toISOString(),
                value: 1,
                quality: 'good',
              }),
            ),
          );
    }),
  );
  show();

  expect(await screen.findByText('共 200 筆')).toBeTruthy();
  expect(await exportCsv()).toHaveLength(1 + 1000);
});

it('沒有保存的數值時不能匯出', async () => {
  show();
  await screen.findByText('共 0 筆');

  expect((await exportButton()).disabled).toBe(true);
  expect(screen.getByText('沒有可匯出的紀錄')).toBeTruthy();
});

it('曲線匯出畫面上的各時段，沒有資料的時段留空，不含尚未到的時段', async () => {
  const step = 5 * minute;
  const begin = Math.floor(Date.now() / step) * step - 2 * step;
  const bucket = (index: number, value: number | null) => ({
    at: new Date(begin + index * step).toISOString(),
    minimum: value,
    average: value === null ? null : value + 0.5,
    maximum: value === null ? null : value + 1,
  });
  trend = {
    from: new Date(begin).toISOString(),
    to: new Date(begin + 5 * step).toISOString(),
    recordedFrom: new Date(begin).toISOString(),
    minimum: 18,
    average: 19.5,
    maximum: 21,
    points: [
      bucket(0, 18),
      bucket(1, null),
      { ...bucket(2, 20), minimum: 20.000000000000004, average: 20.51234567 },
      bucket(3, null),
      bucket(4, null),
    ],
  };
  show();
  fireEvent.click(await screen.findByRole('button', { name: '曲線' }));

  expect(await exportCsv()).toEqual([
    '時間,設備,點位,最低,平均,最高,單位',
    `${text(begin)},空調箱,'=送風溫度,18,18.5,19,°C`,
    `${text(begin + step)},空調箱,'=送風溫度,,,,°C`,
    `${text(begin + 2 * step)},空調箱,'=送風溫度,20,20.512346,21,°C`,
  ]);
  expect(recorded).toEqual([
    { content: 'value-trend', format: 'csv', rows: 3 },
  ]);
});

it('曲線整段沒有資料時不能匯出', async () => {
  trend = {
    from: '2026-01-01T00:00:00Z',
    to: '2026-01-02T00:00:00Z',
    recordedFrom: null,
    minimum: null,
    average: null,
    maximum: null,
    points: [],
  };
  show();
  fireEvent.click(await screen.findByRole('button', { name: '曲線' }));

  expect(await screen.findByText('沒有可匯出的紀錄')).toBeTruthy();
  expect((await exportButton()).disabled).toBe(true);
});
