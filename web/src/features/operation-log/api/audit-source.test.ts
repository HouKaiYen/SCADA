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
  it('登入類只向伺服器查詢一次（分類 session），新的在前', async () => {
    let requests = 0;
    server.use(
      http.get(base + '/api/audit', ({ request }) => {
        requests += 1;
        const url = new URL(request.url);
        expect(url.searchParams.get('category')).toBe('session');
        expect(url.searchParams.get('operation')).toBeNull();
        expect(url.searchParams.get('actor')).toBe('admin');
        expect(url.searchParams.get('limit')).toBe('200');
        return HttpResponse.json([
          row({
            id: 'b',
            operation: 'session.delete',
            occurredAt: '2026-12-23T10:00:00Z',
          }),
          row({ id: 'a', occurredAt: '2026-12-23T09:00:00Z' }),
        ]);
      }),
    );
    const page = await loadLoginRecords({ actor: 'admin' }, undefined, client);
    expect(requests).toBe(1);
    expect(page.entries.map(({ id }) => id)).toEqual(['b', 'a']);
    expect(page.entries[0]).toMatchObject({
      sourceIp: '10.0.0.1',
      target: null,
      targetName: null,
    });
  });

  it('保留伺服器解析的對象名稱', async () => {
    server.use(
      http.get(base + '/api/audit', () =>
        HttpResponse.json([
          row({
            target: '8c1f0a52-0000-0000-0000-000000000000',
            targetName: '空調 / 空調機房 / AHU-01',
          }),
        ]),
      ),
    );
    const page = await loadConfigRecords({}, client);
    expect(page.entries[0]).toMatchObject({
      target: '8c1f0a52-0000-0000-0000-000000000000',
      targetName: '空調 / 空調機房 / AHU-01',
    });
    expect(page.truncated).toBe(false);
  });

  it('指定登入失敗時帶操作 session.create 並留下非 2xx', async () => {
    server.use(
      http.get(base + '/api/audit', ({ request }) => {
        const params = new URL(request.url).searchParams;
        expect(params.get('operation')).toBe('session.create');
        expect(params.get('category')).toBe('session');
        return HttpResponse.json([
          row({ id: 'ok' }),
          row({ id: 'bad', outcome: '401' }),
        ]);
      }),
    );
    const page = await loadLoginRecords({}, '登入失敗', client);
    expect(page.entries.map(({ id }) => id)).toEqual(['bad']);
  });

  it('指定被速率限制時只留下 429 的登入嘗試', async () => {
    server.use(
      http.get(base + '/api/audit', () =>
        HttpResponse.json([
          row({ id: 'bad', outcome: '401' }),
          row({ id: 'limited', outcome: '429' }),
        ]),
      ),
    );
    const page = await loadLoginRecords({}, '被速率限制', client);
    expect(page.entries.map(({ id }) => id)).toEqual(['limited']);
  });

  it('設定變更類向伺服器查詢分類 config 並保留伺服器回傳的列', async () => {
    server.use(
      http.get(base + '/api/audit', ({ request }) => {
        const params = new URL(request.url).searchParams;
        expect(params.get('category')).toBe('config');
        expect(params.get('operation')).toBe('equipment.create');
        return HttpResponse.json([
          row({ id: 'c', operation: 'equipment.create' }),
        ]);
      }),
    );
    const page = await loadConfigRecords(
      { operation: 'equipment.create' },
      client,
    );
    expect(page.entries.map(({ id }) => id)).toEqual(['c']);
  });

  it('取回筆數達上限 200 時標示可能還有更舊的紀錄', async () => {
    const full = (count: number) =>
      http.get(base + '/api/audit', () =>
        HttpResponse.json(
          Array.from({ length: count }, (_, index) =>
            row({ id: String(index), operation: 'equipment.create' }),
          ),
        ),
      );
    server.use(full(200));
    expect((await loadConfigRecords({}, client)).truncated).toBe(true);
    expect((await loadLoginRecords({}, undefined, client)).truncated).toBe(
      true,
    );
    server.use(full(199));
    expect((await loadConfigRecords({}, client)).truncated).toBe(false);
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
