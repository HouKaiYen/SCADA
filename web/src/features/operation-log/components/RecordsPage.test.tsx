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
import { SwitchHistory } from './SwitchHistory';

const at = (path: string) => new URL(path, window.location.href).href;

let requested: string[] = [];
const operation = (next: object) => ({
  id: '1',
  at: '2026-12-24T01:00:00Z',
  source: 'rule',
  actor: '火警停空調',
  target: '空調箱－啟停',
  action: 'control',
  value: 0,
  valueText: '停止',
  result: 'success',
  reason: null,
  detail: null,
  scheduledAt: null,
  ...next,
});

const server = setupServer(
  http.get(at('/api/operation-log'), ({ request }) => {
    const { search, searchParams } = new URL(request.url);
    requested.push(search);
    return HttpResponse.json(
      searchParams.get('before')
        ? {
            items: [
              operation({
                id: '2',
                source: 'schedule',
                actor: '公共區照明',
                result: 'missed',
                reason: 'missed',
                scheduledAt: '2026-12-23T00:00:00Z',
              }),
            ],
            next: null,
          }
        : { items: [operation({})], next: '123_abc' },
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
  it('操作類列出伺服器紀錄，依條件查詢並可載入更早的紀錄', async () => {
    asRole(false);
    show();
    expect(await screen.findByText('停止')).toBeTruthy();
    expect(screen.getByText('已列出 1 筆，還有更早的紀錄')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '載入更早的紀錄' }));
    expect(await screen.findByText('伺服器停機期間錯過，不補做')).toBeTruthy();
    expect(screen.getByText('共 2 筆')).toBeTruthy();
    expect(requested.at(-1)).toContain('before=123_abc');
    fireEvent.change(screen.getByLabelText('來源'), {
      target: { value: 'rule' },
    });
    await screen.findByText('已列出 1 筆，還有更早的紀錄');
    expect(requested.at(-1)).toContain('source=rule');
  });

  it('操作員有操作與數值，沒有登入與設定變更', async () => {
    asRole(false);
    show();
    expect(await screen.findByRole('heading', { name: '紀錄' })).toBeTruthy();
    await screen.findByText(/\d+ 筆/);
    expect(await screen.findByRole('tab', { name: '數值' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: '登入' })).toBeNull();
    expect(screen.queryByRole('tab', { name: '設定變更' })).toBeNull();
  });

  it('工程人員另有登入與設定變更；登入類列出動作、來源 IP 與瀏覽器簡稱', async () => {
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

describe('最近開關紀錄', () => {
  it('只列出成功的連動啟停與總開關操作', async () => {
    server.use(
      http.get(at('/api/operation-log'), ({ request }) => {
        // 由伺服器篩選動作與結果，不必翻完全部紀錄
        const query = new URL(request.url).searchParams;
        return HttpResponse.json({
          items: [
            operation({
              id: '1',
              source: 'manual',
              actor: 'admin',
              target: '連動「火警停空調」',
              action: 'control.interlock-disable',
            }),
            operation({
              id: '2',
              target: '連動「火警停空調」',
              action: 'control.interlock-publish',
            }),
            operation({
              id: '3',
              target: '連動總開關',
              action: 'control.interlock-pause-all',
              result: 'failed',
            }),
          ].filter(
            ({ action, result }) =>
              query.getAll('action').includes(action) &&
              query.get('result') === result,
          ),
          next: null,
        });
      }),
    );
    render(
      <QueryClientProvider client={createQueryClient()}>
        <SwitchHistory />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('「火警停空調」')).toBeTruthy();
    expect(screen.getByText('最近開關紀錄（1）')).toBeTruthy();
  });
});
