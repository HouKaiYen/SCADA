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
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import type { ReactNode } from 'react';
import { sessionQuery, type Session } from '@/features/auth';
import { createQueryClient } from '@/shared/api';
import { captureDownloads } from '@/shared/test';
import { ConfigRecords, LoginRecords } from './AuditRecords';
import { ControlConflicts } from './ControlConflicts';
import { OperationLog } from './OperationLog';

const at = (path: string) => new URL(path, window.location.href).href;
const requests: URLSearchParams[] = [];
const recorded: unknown[] = [];
const operation = (id: string, next: object = {}) => ({
  id,
  at: '2026-12-26T01:00:05Z',
  source: 'manual',
  actor: '王小明',
  target: '=1+1',
  action: 'control',
  value: -5,
  valueText: null,
  result: 'success',
  reason: null,
  detail: null,
  scheduledAt: null,
  ...next,
});
const command = (next: object) => ({
  at: '2026-12-26T01:00:00Z',
  source: 'manual',
  name: '王小明',
  when: null,
  value: 1,
  valueText: '開',
  ...next,
});
const audit = (id: string, second: number, next: object = {}) => ({
  id,
  occurredAt: `2026-12-26T01:00:${String(second % 60).padStart(2, '0')}.000001+00:00`,
  actor: 'system',
  operation: 'session.create',
  target: null,
  targetName: null,
  outcome: '204',
  sourceIp: '10.0.0.1',
  userAgent: null,
  ...next,
});
let audits: object[][] = [];

const server = setupServer(
  http.get(at('/api/equipment'), () => HttpResponse.json([])),
  http.get(at('/api/operation-log'), ({ request }) => {
    const query = new URL(request.url).searchParams;
    requests.push(query);
    return HttpResponse.json(
      query.get('before')
        ? {
            items: [
              operation('2', {
                source: 'schedule',
                actor: '下班',
                action: 'schedule.enable',
                result: 'skipped',
                reason: 'holiday',
                scheduledAt: '2026-12-25T10:00:00Z',
              }),
            ],
            next: null,
          }
        : { items: [operation('1')], next: '123_abc' },
    );
  }),
  http.get(at('/api/control-conflicts'), ({ request }) => {
    requests.push(new URL(request.url).searchParams);
    return HttpResponse.json({
      items: [
        {
          id: '1',
          target: 'AHU-01',
          first: command({}),
          second: command({
            at: '2026-12-26T01:00:20Z',
            source: 'rule',
            name: '火警',
            when: '成立時',
            value: 0,
            valueText: null,
          }),
          final: true,
        },
      ],
      next: null,
    });
  }),
  http.get(at('/api/audit'), ({ request }) => {
    const query = new URL(request.url).searchParams;
    requests.push(query);
    const index = requests.filter((item) => item.get('to')).length;
    return HttpResponse.json(
      query.get('to') ? (audits[index - 1] ?? []) : (audits[0] ?? []),
    );
  }),
  http.post(at('/api/exports'), async ({ request }) => {
    recorded.push(await request.json());
    return new HttpResponse(null, { status: 204 });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  requests.length = 0;
  recorded.length = 0;
  audits = [];
  cleanup();
});
afterAll(() => server.close());

function show(screenUnderTest: ReactNode) {
  const client = createQueryClient();
  client.setQueryData(sessionQuery.queryKey, {
    viewOnly: false,
  } as Session);
  render(
    <QueryClientProvider client={client}>
      {screenUnderTest}
    </QueryClientProvider>,
  );
}

/** 按匯出、選 CSV，回傳下載檔案的各列。 */
async function exportCsv() {
  const downloads = captureDownloads();
  const button = screen.getByRole<HTMLButtonElement>('button', {
    name: '匯出',
  });
  await waitFor(() => expect(button.disabled).toBe(false));
  requests.length = 0;
  fireEvent.click(button);
  fireEvent.click(screen.getByRole('menuitem', { name: /CSV/ }));
  await waitFor(() => expect(downloads).toHaveLength(1));
  return (await downloads[0]!.blob.text()).split('\r\n').slice(0, -1);
}

it('操作紀錄匯出目前條件的全部結果，欄位與文字同畫面', async () => {
  show(<OperationLog />);
  await screen.findByText('王小明');
  fireEvent.change(screen.getByLabelText('結果'), {
    target: { value: 'skipped' },
  });
  await screen.findByText('王小明');
  const before = Date.now();
  const lines = await exportCsv();

  expect(lines).toEqual([
    '時間,來源,操作人／名稱,對象,動作,結果,原定時間,原因',
    "2026-12-26 09:00:05,手動,王小明,'=1+1,-5,成功,,",
    "2026-12-26 09:00:05,排程,下班,'=1+1,啟用,未執行,2026-12-25 18:00:00,假日例外",
  ]);
  const pages = requests.filter((query) => query.get('limit') === '200');
  expect(pages.map((query) => query.get('before'))).toEqual([null, '123_abc']);
  for (const query of pages) {
    expect(query.get('result')).toBe('skipped');
    expect(Date.parse(query.get('to')!)).toBeGreaterThanOrEqual(before);
    expect(query.get('to')).toBe(pages[0]!.get('to'));
  }
  expect(recorded).toEqual([
    { content: 'operation-log', format: 'csv', rows: 2 },
  ]);
});

it('控制衝突匯出先後兩次控制與原因', async () => {
  show(<ControlConflicts />);
  await screen.findByText('AHU-01');
  const lines = await exportCsv();

  expect(lines).toEqual([
    '對象,第一次時間,第一次來源,第一次名稱,第一次設定值,第二次時間,第二次來源,第二次名稱,第二次設定值,原因與結果',
    'AHU-01,2026-12-26 09:00:00,手動,王小明,開,2026-12-26 09:00:20,連動,火警,0,王小明 手動設為「開」，20 秒後被連動「火警」（成立時）改為「0」；目前以「0」為準。',
  ]);
  const page = requests.find((query) => query.get('limit') === '200')!;
  expect(page.get('withinSeconds')).toBe('600');
  expect(page.get('to')).toBeTruthy();
  expect(recorded).toEqual([
    { content: 'control-conflicts', format: 'csv', rows: 1 },
  ]);
});

it('登入紀錄超過一批時以時間接續讀取，不重複也不遺漏', async () => {
  const first = Array.from({ length: 200 }, (_, index) =>
    audit(`a${index}`, 59 - Math.floor(index / 4)),
  );
  audits = [first, [first.at(-1)!, audit('b', 1)]];
  show(<LoginRecords />);
  await screen.findByText(/已顯示最新 200 筆/);
  const lines = await exportCsv();

  expect(lines[0]).toBe('時間,帳號,動作,來源 IP,瀏覽器,結果');
  expect(lines).toHaveLength(1 + 201);
  expect(lines[1]).toBe('2026-12-26 09:00:59,系統,登入成功,10.0.0.1,—,成功');
  expect(requests.map((query) => query.get('to'))).toEqual([
    expect.any(String),
    '2026-12-26T01:00:10.000002+00:00',
  ]);
  expect(recorded).toEqual([
    { content: 'login-records', format: 'csv', rows: 201 },
  ]);
});

it('設定變更紀錄匯出畫面上的操作與對象文字', async () => {
  audits = [
    [
      audit('1', 1, {
        actor: 'engineer',
        operation: 'record.export',
        target: 'alarm-history',
        targetName: '警報歷史、Excel、350 筆',
      }),
    ],
  ];
  show(<ConfigRecords />);
  await screen.findByRole('cell', { name: '警報歷史、Excel、350 筆' });
  const lines = await exportCsv();

  expect(lines).toEqual([
    '時間,帳號,操作,對象,來源 IP,結果',
    '2026-12-26 09:00:01,engineer,匯出,警報歷史、Excel、350 筆,10.0.0.1,成功',
  ]);
});
