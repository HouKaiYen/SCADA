import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createApiClient, UnauthorizedError } from '@/shared/api';
import {
  changeInitialPassword,
  loadSession,
  signIn,
  signOut,
} from './session-source';

const base = 'http://scada.test';
const client = createApiClient(base);
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const signedIn = (
  permissions: object,
  roleId: string,
  subsystems: object[] = [],
) => [
  http.get(base + '/api/sessions/current', () =>
    HttpResponse.json(permissions),
  ),
  http.get(base + '/api/capabilities', () =>
    HttpResponse.json({
      roleId,
      manageRoles: roleId === 'engineer',
      fullAccess: roleId === 'engineer',
      subsystems,
      devices: [],
      switches: [],
    }),
  ),
];

describe('loadSession', () => {
  it('未登入時沒有身分', async () => {
    server.use(
      http.get(
        base + '/api/sessions/current',
        () => new HttpResponse(null, { status: 401 }),
      ),
      http.get(
        base + '/api/capabilities',
        () => new HttpResponse(null, { status: 401 }),
      ),
    );
    await expect(loadSession(client)).resolves.toBeNull();
  });

  it('操作員沒有工程區，工程人員有', async () => {
    server.use(
      ...signedIn(
        {
          username: 'op',
          control: true,
          import: false,
          passwordChangeRecommended: false,
        },
        'operator',
      ),
    );
    await expect(loadSession(client)).resolves.toEqual({
      username: 'op',
      roleId: 'operator',
      roleLabel: '操作員',
      canControl: true,
      canEngineer: false,
      viewOnly: false,
      expiresInSeconds: 0,
      manageRoles: false,
      viewableSubsystems: [],
      passwordChangeRecommended: false,
    });

    server.use(
      ...signedIn(
        {
          username: 'admin',
          control: true,
          import: true,
          passwordChangeRecommended: true,
        },
        'engineer',
      ),
    );
    const admin = await loadSession(client);
    expect(admin).toMatchObject({
      roleLabel: '工程人員',
      canEngineer: true,
      manageRoles: true,
      passwordChangeRecommended: true,
    });
  });
});

describe('可查看的子系統', () => {
  it('自訂角色只含有「查看」授權的子系統；工程人員不受限', async () => {
    const permissions = {
      username: 'night',
      control: true,
      import: false,
      passwordChangeRecommended: false,
    };
    server.use(
      ...signedIn(permissions, 'night', [
        { id: 'lighting', actions: ['view', 'controlStart'] },
        { id: 'hvac', actions: ['controlStart'] },
      ]),
    );
    expect((await loadSession(client))?.viewableSubsystems).toEqual([
      'lighting',
    ]);

    server.use(...signedIn({ ...permissions, import: true }, 'engineer'));
    expect((await loadSession(client))?.viewableSubsystems).toBeNull();
  });
});

describe('登入、登出與更換初始密碼', () => {
  it('送出帳號密碼；錯誤時為未授權而不導向', async () => {
    let body: unknown;
    server.use(
      http.post(base + '/api/sessions', async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await signIn('op', 'secret-password', client);
    expect(body).toEqual({ username: 'op', password: 'secret-password' });

    server.use(
      http.post(
        base + '/api/sessions',
        () => new HttpResponse(null, { status: 401 }),
      ),
    );
    await expect(signIn('op', 'wrong', client)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('登出與更換初始密碼', async () => {
    let password: unknown;
    let loggedOut = false;
    server.use(
      http.delete(base + '/api/sessions/current', () => {
        loggedOut = true;
        return new HttpResponse(null, { status: 204 });
      }),
      http.put(base + '/api/sessions/current/password', async ({ request }) => {
        password = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await signOut(client);
    expect(loggedOut).toBe(true);
    await changeInitialPassword('admin', 'new-password-2026', client);
    expect(password).toEqual({
      currentPassword: 'admin',
      newPassword: 'new-password-2026',
    });
  });
});

describe('登入到期', () => {
  it('讀出僅供查看與剩餘秒數', async () => {
    server.use(
      ...signedIn(
        {
          username: 'operator',
          control: true,
          viewOnly: true,
          expiresInSeconds: 0,
        },
        'operator',
      ),
    );

    await expect(loadSession(client)).resolves.toMatchObject({
      canControl: true,
      viewOnly: true,
      expiresInSeconds: 0,
    });
  });
});
