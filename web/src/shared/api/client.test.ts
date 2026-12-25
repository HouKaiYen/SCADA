import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  clientId,
  createApiClient,
  loginUrl,
  onLockRejected,
  onSessionExpired,
  onUnauthorized,
  send,
} from './client';
import {
  allMessages,
  ConflictError,
  ForbiddenError,
  messagesAt,
  NetworkError,
  retryOnNetworkError,
  ServerError,
  SessionExpiredError,
  UnauthorizedError,
  ValidationError,
} from './errors';

const base = 'http://scada.test';
const path = base + '/api/site/configuration';
const server = setupServer();
const api = createApiClient(base);
const load = () => send(api.GET('/api/site/configuration'));
const problem = (status: number, body: object) =>
  HttpResponse.json(body, {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('send', () => {
  it('每個請求帶這個瀏覽器分頁的代號，供伺服器辨識編輯登記的持有者', async () => {
    const seen: (string | null)[] = [];
    server.use(
      http.get(path, ({ request }) => {
        seen.push(request.headers.get('X-Client-Id'));
        return HttpResponse.json({ revision: 1 });
      }),
    );
    await load();
    await load();
    expect(seen[0]).toBe(clientId);
    expect(seen[0]).toMatch(/^[0-9a-f]{32}$/);
    expect(seen[1]).toBe(seen[0]);
  });

  it('成功時回傳內容並帶 Cookie', async () => {
    let credentials: RequestCredentials | undefined;
    server.use(
      http.get(path, ({ request }) => {
        credentials = request.credentials;
        return HttpResponse.json({ revision: 3 });
      }),
    );
    await expect(load()).resolves.toEqual({ revision: 3 });
    expect(credentials).toBe('same-origin');
  });

  it('400 對應欄位路徑，無法對應的錯誤列在頂端', async () => {
    server.use(
      http.put(path, () =>
        problem(400, {
          title: '內容不符合規則',
          errors: {
            'pages[1].name': ['頁面名稱重複'],
            'pages[4].name': ['頁面名稱重複'],
            '': ['取消配置的子系統頁面仍有設備'],
          },
          details: [{ code: 'duplicate' }],
        }),
      ),
    );
    const error = await send(
      api.PUT('/api/site/configuration', { body: {} as never }),
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ValidationError);
    expect(messagesAt(error, 'pages[1].name')).toEqual(['頁面名稱重複']);
    expect(messagesAt(error, 'pages[0].name')).toEqual([]);
    expect(allMessages(error)).toEqual([
      { path: 'pages[1].name', message: '頁面名稱重複' },
      { path: 'pages[4].name', message: '頁面名稱重複' },
      { path: '', message: '取消配置的子系統頁面仍有設備' },
    ]);
    expect((error as ValidationError).details).toEqual([{ code: 'duplicate' }]);
  });

  it('空白的 400 仍為驗證錯誤並有頂端訊息', async () => {
    server.use(http.get(path, () => new HttpResponse(null, { status: 400 })));
    const error = await load().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ValidationError);
    expect(allMessages(error)).toEqual([
      { path: '', message: '內容不符合規則' },
    ]);
  });

  it('409 帶原因代碼與說明', async () => {
    server.use(
      http.get(path, () =>
        problem(409, {
          code: 'revisionConflict',
          detail: '資料已被其他人更新，請重新讀取後再修改。',
        }),
      ),
    );
    const error = await load().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).code).toBe('revisionConflict');
    expect((error as ConflictError).message).toBe(
      '資料已被其他人更新，請重新讀取後再修改。',
    );
  });

  it('403 為沒有權限', async () => {
    server.use(http.get(path, () => new HttpResponse(null, { status: 403 })));
    const error = await load().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ForbiddenError);
    expect((error as Error).message).toBe('沒有權限執行此操作');
  });

  it('401 交給登入處理並中止', async () => {
    const handler = vi.fn();
    onUnauthorized(handler);
    server.use(http.get(path, () => new HttpResponse(null, { status: 401 })));
    await expect(load()).rejects.toBeInstanceOf(UnauthorizedError);
    expect(handler).toHaveBeenCalledOnce();
  });

  it('登入與身分查詢的 401 不導向登入頁', async () => {
    const handler = vi.fn();
    onUnauthorized(handler);
    server.use(http.get(path, () => new HttpResponse(null, { status: 401 })));
    await expect(
      send(api.GET('/api/site/configuration'), {
        redirectOnUnauthorized: false,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    expect(handler).not.toHaveBeenCalled();
  });

  it('連不上伺服器與伺服器錯誤分開', async () => {
    server.use(http.get(path, () => HttpResponse.error()));
    await expect(load()).rejects.toBeInstanceOf(NetworkError);
    server.use(http.get(path, () => new HttpResponse(null, { status: 500 })));
    await expect(load()).rejects.toBeInstanceOf(ServerError);
  });
});

describe('重試與登入網址', () => {
  it('只有連線錯誤會重試，最多三次', () => {
    expect(retryOnNetworkError(0, new NetworkError())).toBe(true);
    expect(retryOnNetworkError(3, new NetworkError())).toBe(false);
    expect(retryOnNetworkError(0, new ConflictError('revisionConflict'))).toBe(
      false,
    );
    expect(retryOnNetworkError(0, new ForbiddenError())).toBe(false);
  });

  it('登入後返回原本的網址', () => {
    expect(
      loginUrl({
        pathname: '/monitoring/hvac',
        search: '?page=3F',
        hash: '',
      }),
    ).toBe('/login?redirect=%2Fmonitoring%2Fhvac%3Fpage%3D3F');
  });

  it('在更換初始密碼頁到期時，返回原本要去的頁面', () => {
    const place = (search: string) =>
      loginUrl({ pathname: '/change-password', search, hash: '' });
    expect(place('?redirect=%2Fmonitoring%3Fpage%3D3F')).toBe(
      '/login?redirect=%2Fmonitoring%3Fpage%3D3F',
    );
    expect(place('')).toBe('/login');
  });
});

describe('登入到期', () => {
  const expired = () => problem(401, { code: 'sessionExpired' });

  it('不導向登入頁，改通知到期，並分辨操作與讀取', async () => {
    const redirect = vi.fn();
    const handler = vi.fn();
    onUnauthorized(redirect);
    onSessionExpired(handler);
    server.use(http.get(path, expired), http.put(path, expired));

    await expect(load()).rejects.toBeInstanceOf(SessionExpiredError);
    await expect(
      send(api.PUT('/api/site/configuration', { body: {} as never })),
    ).rejects.toThrow('登入已到期，請重新登入後再操作');

    expect(redirect).not.toHaveBeenCalled();
    expect(handler.mock.calls).toEqual([[false], [true]]);
  });

  it('自行處理 401 的查詢不觸發通知', async () => {
    const handler = vi.fn();
    onSessionExpired(handler);
    server.use(http.get(path, expired));

    await expect(
      send(api.GET('/api/site/configuration'), {
        redirectOnUnauthorized: false,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedError);

    expect(handler).not.toHaveBeenCalled();
  });
});

describe('寫入被編輯登記擋下', () => {
  it('409 lockedByOther 時通知持有登記的畫面，其他衝突不通知', async () => {
    let code = 'lockedByOther';
    server.use(
      http.put('*/api/equipment/e1', () =>
        HttpResponse.json({ code }, { status: 409 }),
      ),
    );
    let notified = 0;
    const unsubscribe = onLockRejected(() => notified++);
    const write = () =>
      send(
        api.PUT('/api/equipment/{id}', {
          params: { path: { id: 'e1' } },
          body: {} as never,
        }),
      ).catch(() => undefined);
    await write();
    code = 'conflict';
    await write();
    unsubscribe();
    code = 'lockedByOther';
    await write();
    expect(notified).toBe(1);
  });
});
