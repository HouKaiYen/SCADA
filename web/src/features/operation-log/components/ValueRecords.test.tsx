// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createQueryClient } from '@/shared/api';
import { ValueRecords } from './ValueRecords';

const at = (path: string) => new URL(path, window.location.href).href;
const point = (id: string, equipment: string, patch: object = {}) => ({
  id,
  name: `${id}點`,
  unit: '°C',
  equipmentId: equipment,
  equipmentName: `${equipment}設備`,
  subsystemId: 'hvac',
  recording: true,
  ...patch,
});
const sample = (sampledAt: string, value: number | null, quality = 'good') => ({
  pointId: 'x',
  sampledAt,
  value,
  quality,
});

let requested: URL[] = [];
const server = setupServer(
  http.get(at('/api/recorded-points'), () =>
    HttpResponse.json([
      point('溫度', '空調箱'),
      point('壓力', '空調箱', { unit: 'bar', recording: false }),
      point('水位', '水箱', { subsystemId: 'plumbing', unit: 'm' }),
    ]),
  ),
  http.get(at('/api/points/:id/history'), ({ request, params }) => {
    requested.push(new URL(request.url));
    if (params.id !== '溫度') return HttpResponse.json([]);
    const first = !requested
      .at(-1)!
      .searchParams.get('before')!
      .startsWith('2026-12-20T02');
    // 伺服器由舊到新；第一頁剛好達到一次載入的筆數
    return HttpResponse.json(
      first
        ? Array.from({ length: 200 }, (_, index) =>
            index === 199
              ? sample('2026-12-20T05:19:00Z', null, 'communicationLost')
              : sample(
                  new Date(Date.UTC(2026, 11, 20, 2, index)).toISOString(),
                  index / 10,
                ),
          )
        : [sample('2026-12-20T01:00:00Z', 99.5)],
    );
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  requested = [];
  cleanup();
});
afterAll(() => server.close());

const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ValueRecords />
    </QueryClientProvider>,
  );
const rows = () => within(screen.getByRole('table')).getAllByRole('row');

describe('數值紀錄', () => {
  it('列出點位保存的數值，新的在前，並可接續載入', async () => {
    show();
    expect(
      await screen.findByText('已列出 200 筆，還有更早的紀錄'),
    ).toBeTruthy();
    expect(rows()[1].textContent).toContain('通訊中斷');
    expect(rows()[2].textContent).toContain('19.8 °C');
    fireEvent.click(screen.getByRole('button', { name: '載入更早的紀錄' }));
    expect(await screen.findByText('共 201 筆')).toBeTruthy();
    expect(rows().at(-1)!.textContent).toContain('99.5 °C');
    expect(requested.at(-1)!.searchParams.get('before')).toBe(
      '2026-12-20T02:00:00.000Z',
    );
  });

  it('依設備與點位查詢，已停止記錄的點位會說明', async () => {
    show();
    await screen.findByText(/已列出 200 筆/);
    fireEvent.change(screen.getByLabelText('數值'), {
      target: { value: '壓力' },
    });
    expect(await screen.findByText('這段日期沒有保存的紀錄。')).toBeTruthy();
    expect(screen.getByText(/已停止記錄/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('設備'), {
      target: { value: '水箱' },
    });
    await screen.findByText('這段日期沒有保存的紀錄。');
    expect(decodeURI(requested.at(-1)!.pathname)).toBe(
      '/api/points/水位/history',
    );
  });

  it('日期含起日與迄日整天；起日晚於迄日時不查詢', async () => {
    show();
    await screen.findByText(/已列出 200 筆/);
    fireEvent.change(screen.getByLabelText('從'), {
      target: { value: '2026-12-01' },
    });
    fireEvent.change(screen.getByLabelText('到'), {
      target: { value: '2026-12-02' },
    });
    await screen.findByText(/已列出 200 筆/);
    const { searchParams } = requested.at(-1)!;
    expect(searchParams.get('from')).toBe(new Date(2026, 11, 1).toISOString());
    expect(searchParams.get('before')).toBe(
      new Date(2026, 11, 3).toISOString(),
    );
    const count = requested.length;
    fireEvent.change(screen.getByLabelText('從'), {
      target: { value: '2026-12-05' },
    });
    expect(await screen.findByText('起日不能晚於迄日。')).toBeTruthy();
    expect(requested).toHaveLength(count);
  });

  it('沒有保存歷史的數值時說明在哪裡設定', async () => {
    server.use(
      http.get(at('/api/recorded-points'), () => HttpResponse.json([])),
    );
    show();
    expect(await screen.findByText(/目前沒有記錄中的數值/)).toBeTruthy();
    expect(screen.getByText(/資料儲存/)).toBeTruthy();
  });
});
