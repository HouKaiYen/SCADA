import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createApiClient, ForbiddenError } from '@/shared/api';
import { loadConfigRecords, loadLoginRecords } from './audit-source';

const base = 'http://scada.test';
const client = createApiClient(base);
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const row = (patch: Record<string, unknown>) => ({
  id: 'x',
  occurredAt: '2026-12-23T09:00:00Z',
  actor: 'admin',
  operation: 'session.create',
  target: null,
  outcome: '200',
  source: null,
  feedback: null,
  sourceIp: '10.0.0.1',
  userAgent: 'curl/8.4.0',
  ...patch,
});

describe('稽核紀錄來源', () => {
  it('登入類逐一查詢登入相關操作，合併後新的在前', async () => {
    const asked: (string | null)[] = [];
    server.use(
      http.get(base + '/api/audit', ({ request }) => {
        const url = new URL(request.url);
        const operation = url.searchParams.get('operation');
        asked.push(operation);
        expect(url.searchParams.get('actor')).toBe('admin');
        expect(url.searchParams.get('limit')).toBe('200');
        return HttpResponse.json(
          operation === 'session.create'
            ? [row({ id: 'a', occurredAt: '2026-12-23T09:00:00Z' })]
            : operation === 'session.delete'
              ? [
                  row({
                    id: 'b',
                    operation,
                    occurredAt: '2026-12-23T10:00:00Z',
                  }),
                ]
              : [],
        );
      }),
    );
    const rows = await loadLoginRecords({ actor: 'admin' }, undefined, client);
    expect(asked.sort()).toEqual([
      'session.create',
      'session.delete',
      'session.expire',
      'session.reset',
      'session.revoke',
    ]);
    expect(rows.map(({ id }) => id)).toEqual(['b', 'a']);
    expect(rows[0]).toMatchObject({ sourceIp: '10.0.0.1', target: null });
  });

  it('指定登入失敗時只查登入並留下非 2xx', async () => {
    server.use(
      http.get(base + '/api/audit', ({ request }) => {
        expect(new URL(request.url).searchParams.get('operation')).toBe(
          'session.create',
        );
        return HttpResponse.json([
          row({ id: 'ok' }),
          row({ id: 'bad', outcome: '401' }),
        ]);
      }),
    );
    const rows = await loadLoginRecords({}, '登入失敗', client);
    expect(rows.map(({ id }) => id)).toEqual(['bad']);
  });

  it('設定變更類排除登入與控制命令', async () => {
    server.use(
      http.get(base + '/api/audit', () =>
        HttpResponse.json([
          row({ id: 'c', operation: 'site.configuration.save' }),
          row({ id: 's' }),
          row({ id: 'k', operation: 'control.execute', sourceIp: null }),
        ]),
      ),
    );
    const rows = await loadConfigRecords({}, client);
    expect(rows.map(({ id }) => id)).toEqual(['c']);
  });

  it('沒有稽核查閱權時丟出 ForbiddenError', async () => {
    server.use(
      http.get(
        base + '/api/audit',
        () => new HttpResponse(null, { status: 403 }),
      ),
    );
    await expect(loadConfigRecords({}, client)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});
