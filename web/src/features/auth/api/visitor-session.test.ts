import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { createApiClient } from '@/shared/api';
import { loadGrants, loadSession } from './session-source';

const base = 'http://scada.test';
const client = createApiClient(base);
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const signedOut = () => new HttpResponse(null, { status: 401 });
const anonymous = (subsystems: string[], entered: string[] = []) => [
  http.get(base + '/api/sessions/current', signedOut),
  http.get(base + '/api/capabilities', signedOut),
  http.get(base + '/api/visitor-access', () =>
    HttpResponse.json({ subsystems }),
  ),
  http.post(base + '/api/visitor-sessions', () => {
    entered.push('entered');
    return new HttpResponse(null, { status: 204 });
  }),
];

it('符合訪客條件時是只能查看開放子系統的訪客，沒有任何控制權限', async () => {
  const entered: string[] = [];
  server.use(...anonymous(['ventilation'], entered));
  expect(await loadSession(client)).toMatchObject({
    visitor: true,
    canControl: false,
    canEngineer: false,
    manageRoles: false,
    viewOnly: false,
    viewableSubsystems: ['ventilation'],
  });
  // 先清掉瀏覽器中失效的登入 Cookie，之後的查詢才會視為訪客
  expect(entered).toEqual(['entered']);
});

it('沒有開放的子系統時沒有身分', async () => {
  server.use(...anonymous([]));
  expect(await loadSession(client)).toBeNull();
});

it('訪客沒有任何授權，查詢授權明細不會導向登入頁', async () => {
  server.use(...anonymous(['ventilation']));
  expect(await loadGrants(client)).toEqual({
    fullAccess: false,
    subsystems: [],
    devices: [],
    switches: [],
  });
});
