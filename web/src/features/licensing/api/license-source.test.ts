import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createApiClient } from '@/shared/api';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { invalidLicense } from '../model/license';
import {
  importLicense,
  loadGrant,
  loadHostId,
  notConfigured,
} from './license-source';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const base = 'http://scada.test';
const client = createApiClient(base);
const at = (path: string) => base + path;
const host = 'a'.repeat(64);
const document = { payload: 'eA==', signature: 'c2ln' };

describe('license-source', () => {
  it('主機識別碼取自伺服器的申請檔', async () => {
    server.use(
      http.get(at('/api/licensing/request'), () =>
        HttpResponse.json({ version: 1, hostId: host }),
      ),
    );
    expect(await loadHostId(client)).toBe(host);
  });

  it('尚未授權時沒有授權，已授權時回傳額度', async () => {
    server.use(
      http.get(at('/api/licensing/status'), () =>
        HttpResponse.json({ active: false }),
      ),
    );
    expect(await loadGrant(client)).toBeUndefined();
    server.use(
      http.get(at('/api/licensing/status'), () =>
        HttpResponse.json({ version: 1, hostId: host, pointLimit: 500 }),
      ),
    );
    expect(await loadGrant(client)).toEqual({
      version: 1,
      hostId: host,
      pointLimit: 500,
    });
  });

  it('有效授權檔匯入後回傳新授權', async () => {
    server.use(
      http.put(at('/api/licensing/license'), () =>
        HttpResponse.json({ version: 1, hostId: host, pointLimit: 20 }),
      ),
    );
    expect((await importLicense(document, client)).pointLimit).toBe(20);
  });

  it('無效授權檔（400）顯示一致訊息，未設定公鑰（503）顯示設定提示', async () => {
    server.use(
      http.put(at('/api/licensing/license'), () =>
        HttpResponse.json({ error: 'invalid' }, { status: 400 }),
      ),
    );
    await expect(importLicense(document, client)).rejects.toThrow(
      invalidLicense,
    );
    server.use(
      http.put(at('/api/licensing/license'), () =>
        HttpResponse.json({ title: 'x' }, { status: 503 }),
      ),
    );
    await expect(importLicense(document, client)).rejects.toThrow(
      notConfigured,
    );
  });
});
