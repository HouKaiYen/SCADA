import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ConflictError, createApiClient, ValidationError } from '@/shared/api';
import {
  loadSiteSettings,
  saveSiteSettings,
  toSiteSettings,
  uploadPlan,
} from './site-source';

const base = 'http://scada.test';
const client = createApiClient(base);
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const body = {
  revision: 3,
  plans: [{ id: 'p1', name: 'floor.png', width: 40, height: 20 }],
  pages: [
    { id: 'b1', name: 'B1', planId: 'p1' },
    { id: 'f1', name: '1F', planId: 'p1' },
    { id: 'm1', name: '機房', planId: null },
  ],
  subsystems: [
    { id: 'water', enabled: false, pageIds: [] },
    { id: 'parking', enabled: true, pageIds: ['b1', 'f1'] },
    { id: 'energy', enabled: true, pageIds: [] },
    { id: 'spaceship', enabled: true, pageIds: ['b1'] },
  ],
};

describe('toSiteSettings', () => {
  it('頁面帶出共用的平面圖，子系統依伺服器的順序與啟用狀態', () => {
    const settings = toSiteSettings(body);
    expect(settings.revision).toBe(3);
    expect(settings.pages.map((page) => page.plan?.id ?? null)).toEqual([
      'p1',
      'p1',
      null,
    ]);
    expect(settings.pages[0].plan).toEqual({
      id: 'p1',
      name: 'floor.png',
      width: 40,
      height: 20,
    });
    expect(settings.order).toEqual(['water', 'parking', 'energy']);
    expect(settings.enabled).toEqual({
      water: false,
      parking: true,
      energy: true,
    });
    expect(settings.subsystemPages.parking).toEqual(['b1', 'f1']);
  });

  it('點位總表頁保留類型，儲存時每一頁都帶類型', async () => {
    const settings = toSiteSettings({
      ...body,
      pages: [
        { id: 'b1', name: 'B1', planId: null, kind: 'plan' },
        { id: 'board', name: '總表', planId: null, kind: 'board' },
      ],
    });
    expect(settings.pages.map((page) => page.kind)).toEqual([
      undefined,
      'board',
    ]);
    let sent: { pages: { kind: string }[] } | undefined;
    server.use(
      http.put(base + '/api/site/configuration', async ({ request }) => {
        sent = (await request.json()) as typeof sent;
        return HttpResponse.json(body);
      }),
    );
    await saveSiteSettings(settings, client);
    expect(sent?.pages.map((page) => page.kind)).toEqual(['plan', 'board']);
  });

  it('缺少修訂號的內容視為伺服器錯誤', () => {
    expect(() => toSiteSettings({})).toThrow();
  });
});

describe('案場配置的讀取與儲存', () => {
  it('讀取案場配置', async () => {
    server.use(
      http.get(base + '/api/site/configuration', () => HttpResponse.json(body)),
    );
    expect((await loadSiteSettings(client)).pages).toHaveLength(3);
  });

  it('儲存時送出修訂號、頁面名稱（去空白）、圖面與子系統順序；無頁面的子系統不送頁面', async () => {
    let sent: unknown;
    server.use(
      http.put(base + '/api/site/configuration', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ ...body, revision: 4 });
      }),
    );
    const draft = toSiteSettings(body);
    const saved = await saveSiteSettings(
      {
        ...draft,
        pages: [{ ...draft.pages[0], name: ' B1 ' }, ...draft.pages.slice(1)],
      },
      client,
    );
    expect(saved.revision).toBe(4);
    expect(sent).toEqual({
      revision: 3,
      pages: [
        { id: 'b1', name: 'B1', planId: 'p1', kind: 'plan' },
        { id: 'f1', name: '1F', planId: 'p1', kind: 'plan' },
        { id: 'm1', name: '機房', planId: null, kind: 'plan' },
      ],
      subsystems: [
        { id: 'water', enabled: false, pageIds: [] },
        { id: 'parking', enabled: true, pageIds: ['b1', 'f1'] },
        { id: 'energy', enabled: true, pageIds: [] },
      ],
    });
  });

  it('版本衝突（409）與驗證錯誤（400）分別丟出對應的錯誤', async () => {
    const draft = toSiteSettings(body);
    server.use(
      http.put(base + '/api/site/configuration', () =>
        HttpResponse.json(
          { code: 'revisionConflict', detail: '資料已被其他人更新' },
          { status: 409 },
        ),
      ),
    );
    await expect(saveSiteSettings(draft, client)).rejects.toBeInstanceOf(
      ConflictError,
    );
    server.use(
      http.put(base + '/api/site/configuration', () =>
        HttpResponse.json(
          { errors: { 'pages[1].name': ['頁面名稱重複'] } },
          { status: 400 },
        ),
      ),
    );
    await expect(saveSiteSettings(draft, client)).rejects.toBeInstanceOf(
      ValidationError,
    );
  });
});

describe('uploadPlan', () => {
  const file = (type: string, size = 10) =>
    new File([new Uint8Array(size)], 'floor.png', { type });

  it('不支援的格式與過大的檔案不送出', async () => {
    expect(await uploadPlan(file('application/pdf'), client)).toEqual({
      ok: false,
      error: '只支援 PNG、JPG 圖檔，CAD 圖或 PDF 請先轉成圖片。',
    });
    expect(
      await uploadPlan(file('image/png', 20 * 1024 * 1024 + 1), client),
    ).toEqual({ ok: false, error: '圖檔超過 20 MB，請先縮小。' });
  });

  it('上傳成功回傳伺服器的圖檔識別碼與尺寸', async () => {
    server.use(
      http.post(base + '/api/site/plans', () =>
        HttpResponse.json(
          { id: 'p9', name: 'floor.png', width: 400, height: 200 },
          { status: 201 },
        ),
      ),
    );
    expect(await uploadPlan(file('image/png'), client)).toEqual({
      ok: true,
      plan: { id: 'p9', name: 'floor.png', width: 400, height: 200 },
    });
  });

  it('伺服器拒絕時顯示伺服器的原因', async () => {
    server.use(
      http.post(base + '/api/site/plans', () =>
        HttpResponse.json(
          { errors: { file: ['檔案也可能已損壞'] } },
          { status: 400 },
        ),
      ),
    );
    expect(await uploadPlan(file('image/png'), client)).toEqual({
      ok: false,
      error: '檔案也可能已損壞',
    });
  });
});
