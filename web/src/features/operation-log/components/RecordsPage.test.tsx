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
import { RecordsPage } from './RecordsPage';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

const at = (path: string) => new URL(path, window.location.href).href;
const asRole = (engineer: boolean) =>
  server.use(
    http.get(at('/api/sessions/current'), () =>
      HttpResponse.json({
        username: engineer ? 'admin' : 'op',
        import: engineer,
        control: true,
      }),
    ),
    http.get(at('/api/capabilities'), () =>
      HttpResponse.json({
        roleId: engineer ? 'engineer' : 'operator',
        fullAccess: engineer,
        subsystems: [],
      }),
    ),
  );
const audit = (rows: object[]) =>
  http.get(at('/api/audit'), ({ request }) => {
    const operation = new URL(request.url).searchParams.get('operation');
    return HttpResponse.json(
      rows.filter(
        (row) =>
          !operation || (row as { operation: string }).operation === operation,
      ),
    );
  });
const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RecordsPage />
    </QueryClientProvider>,
  );
const chrome =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

describe('紀錄頁', () => {
  it('操作員只有操作類，沒有分類切換', async () => {
    asRole(false);
    show();
    expect(await screen.findByRole('heading', { name: '紀錄' })).toBeTruthy();
    await screen.findByText(/共 \d+ 筆/);
    expect(screen.queryByRole('tab', { name: '登入' })).toBeNull();
    expect(screen.queryByRole('tab', { name: '設定變更' })).toBeNull();
  });

  it('工程人員看到三類；登入類列出動作、來源 IP 與瀏覽器簡稱', async () => {
    asRole(true);
    server.use(
      audit([
        {
          id: '1',
          occurredAt: '2026-12-23T09:00:00Z',
          actor: 'admin',
          operation: 'session.create',
          target: 'local-accounts',
          outcome: '200',
          sourceIp: '192.168.1.20',
          userAgent: chrome,
        },
        {
          id: '2',
          occurredAt: '2026-12-23T08:00:00Z',
          actor: 'bob',
          operation: 'session.create',
          target: 'local-accounts',
          outcome: '401',
          sourceIp: '192.168.1.21',
          userAgent: null,
        },
      ]),
    );
    show();
    fireEvent.click(await screen.findByRole('tab', { name: '登入' }));
    expect(await screen.findByText('192.168.1.20')).toBeTruthy();
    const table = within(screen.getByRole('table'));
    expect(table.getByText('登入成功')).toBeTruthy();
    expect(table.getByText('登入失敗')).toBeTruthy();
    expect(screen.getByText('Chrome 120／Windows')).toBeTruthy();
    expect(screen.getByRole('tab', { name: '設定變更' })).toBeTruthy();
  });

  it('設定變更類取回筆數達 200 時提示縮小時間範圍', async () => {
    asRole(true);
    server.use(
      audit(
        Array.from({ length: 200 }, (_, index) => ({
          id: String(index),
          occurredAt: '2026-12-23T09:00:00Z',
          actor: 'admin',
          operation: 'equipment.create',
          target: null,
          outcome: '201',
          sourceIp: '10.0.0.1',
          userAgent: chrome,
        })),
      ),
    );
    show();
    fireEvent.click(await screen.findByRole('tab', { name: '設定變更' }));
    expect(await screen.findByText(/共 200 筆/)).toBeTruthy();
    expect(screen.getByText('已顯示最新 200 筆，請縮小時間範圍')).toBeTruthy();
  });

  it('設定變更類以中文顯示操作名稱，未知代碼顯示原文', async () => {
    asRole(true);
    server.use(
      audit([
        {
          id: '1',
          occurredAt: '2026-12-23T09:00:00Z',
          actor: 'admin',
          operation: 'equipment.points.publish',
          target: 'abc',
          targetName: '空調 / 空調機房 / AHU-01',
          outcome: '200',
          sourceIp: '10.0.0.1',
          userAgent: chrome,
        },
        {
          id: '2',
          occurredAt: '2026-12-23T08:00:00Z',
          actor: 'admin',
          operation: 'future.thing',
          target: null,
          outcome: '500',
          sourceIp: '10.0.0.1',
          userAgent: chrome,
        },
      ]),
    );
    show();
    fireEvent.click(await screen.findByRole('tab', { name: '設定變更' }));
    expect(await screen.findByText('future.thing')).toBeTruthy();
    expect(
      within(screen.getByRole('table')).getByText('設備點位儲存'),
    ).toBeTruthy();
    expect(screen.getByText('失敗')).toBeTruthy();
    // 有目前名稱就顯示名稱而非識別碼；沒有名稱時退回原始對象
    expect(screen.getByText('空調 / 空調機房 / AHU-01')).toBeTruthy();
    expect(screen.queryByText('abc')).toBeNull();
  });
});
