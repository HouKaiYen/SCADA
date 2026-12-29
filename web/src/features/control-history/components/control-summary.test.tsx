// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createQueryClient } from '@/shared/api';
import { ControlSummary } from './ControlSummary';

const url = (path: string) => new URL(path, window.location.href).href;
const record = {
  id: 'r1',
  at: '2026-12-15T00:00:00Z',
  source: 'schedule',
  actor: null,
  name: '保全區上下班',
  value: 0,
  outcome: 'skipped',
  feedback: null,
  reason: 'holiday',
  overriddenBy: null,
};

let summary: object = { last: null, next: null };
let requested: string[][] = [];
const server = setupServer(
  http.get(url('/api/control/targets'), ({ request }) => {
    const query = new URL(request.url).searchParams;
    expect(query.get('kind')).toBe('arming');
    requested.push(query.getAll('pointId'));
    return HttpResponse.json([{ pointId: 'ir', ...summary }]);
  }),
  http.get(url('/api/control/targets/ir/history'), () =>
    HttpResponse.json([record]),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
afterEach(cleanup);

const open = (historyOnly = false) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ControlSummary pointId="ir" arming historyOnly={historyOnly} />
    </QueryClientProvider>,
  );

describe('控制摘要', () => {
  it('顯示最後變更的來源與結果、下次排程，展開看紀錄', async () => {
    summary = {
      last: record,
      next: {
        at: '2026-12-15T10:00:00Z',
        value: 1,
        scheduleId: 's',
        name: '保全區上下班',
      },
    };
    open();
    const line = await screen.findByText(/最後：排程「保全區上下班」/);
    expect(line.textContent).toContain('警報關閉 未執行（假日例外）');
    expect(line.textContent).toContain('下次排程：');
    expect(line.textContent).toContain('警報開啟');
    const details = line.closest('details')!;
    details.open = true;
    fireEvent(details, new Event('toggle'));
    expect(await screen.findByRole('listitem')).toBeTruthy();
  });

  it('交還設備自動控制的紀錄沒有值', async () => {
    summary = {
      last: {
        ...record,
        source: 'manual',
        name: 'operator',
        outcome: 'written',
        reason: null,
        released: true,
      },
      next: null,
    };
    open();
    const line = await screen.findByText(/最後：/);
    expect(line.textContent).toContain('交還設備自動控制 成功');
    expect(line.textContent).not.toContain('警報關閉');
  });

  it('開關旁已顯示最後變更與下次排程時，只列控制紀錄與未成功的結果', async () => {
    summary = {
      last: record,
      next: {
        at: '2026-12-15T10:00:00Z',
        value: 1,
        scheduleId: 's',
        name: '保全區上下班',
      },
    };
    open(true);
    const line = await screen.findByText(/控制紀錄/);
    expect(line.textContent).toBe('控制紀錄・最後一次未執行（假日例外）');
  });

  it('沒有紀錄也沒有排程時不顯示', async () => {
    summary = { last: null, next: null };
    const view = open();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(view.container.textContent).toBe('');
  });
});

it('同時顯示多張卡片時只送一次請求；伺服器沒有的點位不顯示', async () => {
  requested = [];
  summary = { last: record, next: null };
  render(
    <QueryClientProvider client={createQueryClient()}>
      {['ir', 'unsaved', 'other'].map((id) => (
        <ControlSummary key={id} pointId={id} arming />
      ))}
    </QueryClientProvider>,
  );
  expect(await screen.findAllByText(/最後：排程/)).toHaveLength(1);
  expect(requested).toEqual([['ir', 'unsaved', 'other']]);
  expect(screen.queryByText(/讀取失敗/)).toBeNull();
});
