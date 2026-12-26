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
import { createQueryClient } from '@/shared/api';
import type { TrendChart } from '@/shared/charts';
import { dateKey } from '@/shared/lib';
import { ValueRecords } from './ValueRecords';

// 圖表本身另有測試；這裡只看送進圖表的資料
vi.mock('@/shared/charts', () => ({
  TrendChart: ({ series }: Parameters<typeof TrendChart>[0]) => (
    <div role="img" aria-label={series.map(({ label }) => label).join('、')} />
  ),
}));

const at = (path: string) => new URL(path, window.location.href).href;
const point = (id: string, name: string) => ({
  id,
  name,
  unit: '°C',
  equipmentId: 'ahu',
  equipmentName: '空調箱',
  subsystemId: 'hvac',
  recording: true,
});
const server = setupServer(
  http.get(at('/api/recorded-points'), () =>
    HttpResponse.json([point('t1', '送風溫度'), point('t2', '回風溫度')]),
  ),
  http.get(at('/api/points/:id/history'), () => HttpResponse.json([])),
  http.get(at('/api/points/:id/trend'), ({ request, params }) => {
    const query = new URL(request.url).searchParams;
    asked.push(`${params.id} ${query.get('period')} ${query.get('date')}`);
    const empty =
      Number(query.get('date')?.slice(0, 4)) < new Date().getFullYear() - 1;
    const figures = empty
      ? { minimum: null, average: null, maximum: null }
      : { minimum: 18, average: 20, maximum: 23 };
    return HttpResponse.json({
      from: '2026-12-25T16:00:00Z',
      to: '2026-12-26T16:00:00Z',
      recordedFrom: '2026-12-01T00:00:00Z',
      ...figures,
      points: [{ at: '2026-12-25T16:00:00Z', ...figures }],
    });
  }),
);
/** 送到伺服器的曲線查詢 */
let asked: string[] = [];
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  asked = [];
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ValueRecords />
    </QueryClientProvider>,
  );
const button = (name: string) => screen.getByRole('button', { name });
const picked = () =>
  screen.getByRole<HTMLSelectElement>('combobox', { name: '數值' });

it('預設是清單，可切到曲線並切回，選取的點位保留', async () => {
  show();
  fireEvent.change(await screen.findByRole('combobox', { name: '數值' }), {
    target: { value: 't2' },
  });
  fireEvent.click(button('曲線'));
  expect(picked().value).toBe('t2');
  expect(await screen.findByRole('img', { name: '平均' })).toBeTruthy();
  expect(screen.getByText('23.0 °C')).toBeTruthy();
  expect(screen.queryByText('範例資料')).toBeNull();

  fireEvent.click(button('清單'));
  expect(picked().value).toBe('t2');
  expect(await screen.findByText('共 0 筆')).toBeTruthy();
});

it('由日改為月、年，點位不變；目前期間不能再往後', async () => {
  show();
  fireEvent.click(await screen.findByRole('button', { name: '曲線' }));
  const next = () => button('下一期') as HTMLButtonElement;
  expect(next().disabled).toBe(true);
  for (const name of ['月', '年']) {
    fireEvent.click(button(name));
    expect(picked().value).toBe('t1');
    expect(next().disabled).toBe(true);
  }
  const today = dateKey(new Date());
  await waitFor(() =>
    expect(asked).toEqual([
      `t1 day ${today}`,
      `t1 month ${today}`,
      `t1 year ${today}`,
    ]),
  );
  fireEvent.click(button('上一期'));
  expect(next().disabled).toBe(false);
});

it('整段沒有資料時說明原因，不顯示圖表', async () => {
  show();
  fireEvent.click(await screen.findByRole('button', { name: '曲線' }));
  fireEvent.click(button('年'));
  fireEvent.change(screen.getByRole('combobox', { name: '日期' }), {
    target: { value: String(new Date().getFullYear() - 4) },
  });
  expect(await screen.findByText(/這段期間沒有紀錄/)).toBeTruthy();
  expect(screen.queryByRole('img')).toBeNull();
});
