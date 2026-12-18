import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ConflictError, createApiClient, ForbiddenError } from '@/shared/api';
import {
  assignAccountRole,
  createAccount,
  deleteRole,
  loadAccounts,
  loadRoles,
  loadRoleOptions,
  saveRole,
} from './account-source';

const base = 'http://scada.test';
const client = createApiClient(base);
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('帳號與角色來源', () => {
  it('讀取伺服器的帳號清單', async () => {
    server.use(
      http.get(base + '/api/auth/accounts', () =>
        HttpResponse.json([
          { username: 'admin', roleId: 'engineer', mustChange: true },
          { username: 'reader', roleId: 'viewer', mustChange: false },
        ]),
      ),
    );
    expect(await loadAccounts(client)).toEqual([
      { username: 'admin', roleId: 'engineer', mustChange: true },
      { username: 'reader', roleId: 'viewer', mustChange: false },
    ]);
  });

  it('沒有帳號管理權限時丟出 ForbiddenError', async () => {
    server.use(
      http.get(
        base + '/api/auth/accounts',
        () => new HttpResponse(null, { status: 403 }),
      ),
    );
    await expect(loadAccounts(client)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('角色選項只取代號、名稱與是否內建', async () => {
    server.use(
      http.get(base + '/api/auth/roles', () =>
        HttpResponse.json([
          { id: 'engineer', name: '工程人員', isBuiltIn: true, grants: [] },
          { id: 'night', name: '夜班', isBuiltIn: false, grants: [{}] },
        ]),
      ),
    );
    expect(await loadRoleOptions(client)).toEqual([
      { id: 'engineer', name: '工程人員', builtIn: true },
      { id: 'night', name: '夜班', builtIn: false },
    ]);
  });

  it('新增帳號送出帳號、密碼與角色；帳號已存在為 ConflictError', async () => {
    let body: unknown;
    server.use(
      http.post(base + '/api/auth/accounts', async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 201 });
      }),
    );
    await createAccount(
      { username: 'night', password: 'a-long-password', roleId: 'viewer' },
      client,
    );
    expect(body).toEqual({
      username: 'night',
      password: 'a-long-password',
      role: 'viewer',
    });

    server.use(
      http.post(
        base + '/api/auth/accounts',
        () => new HttpResponse(null, { status: 409 }),
      ),
    );
    await expect(
      createAccount(
        { username: 'night', password: 'a-long-password', roleId: 'viewer' },
        client,
      ),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('指派角色以帳號為路徑、角色代號為內容', async () => {
    let seen: { path: string; body: unknown } | undefined;
    server.use(
      http.put(
        base + '/api/auth/accounts/:username/role',
        async ({ request, params }) => {
          seen = { path: String(params.username), body: await request.json() };
          return HttpResponse.json({ username: 'reader', roleId: 'operator' });
        },
      ),
    );
    await assignAccountRole('reader', 'operator', client);
    expect(seen).toEqual({ path: 'reader', body: { roleId: 'operator' } });
  });
});

describe('角色明細', () => {
  it('讀取角色並轉成畫面使用的授權：工程人員為全權，其他依伺服器明細', async () => {
    server.use(
      http.get(base + '/api/auth/roles', () =>
        HttpResponse.json([
          {
            id: 'engineer',
            name: '工程人員',
            isBuiltIn: true,
            fullAccess: true,
            subsystems: [],
            devices: [],
            switches: [],
          },
          {
            id: 'night',
            name: '夜班',
            isBuiltIn: false,
            fullAccess: false,
            subsystems: [{ id: 'hvac', actions: ['view', 'controlStart'] }],
            devices: [{ equipmentId: 'e1', actions: ['controlStop'] }],
            switches: ['automationSwitch'],
          },
        ]),
      ),
    );
    const [engineer, night] = await loadRoles(['hvac', 'power'], client);
    expect(engineer).toMatchObject({
      id: 'engineer',
      admin: true,
      builtIn: true,
    });
    expect(engineer.grants.hvac).toContain('configure');
    expect(engineer.switches).toEqual([
      'automationSwitch',
      'loadSheddingSwitch',
    ]);
    expect(night).toEqual({
      id: 'night',
      name: '夜班',
      builtIn: false,
      admin: false,
      grants: { hvac: ['view', 'controlStart'] },
      switches: ['automationSwitch'],
      devices: { e1: ['controlStop'] },
    });
  });

  it('儲存角色只送有授權的子系統與設備例外', async () => {
    let seen: { path: string; body: unknown } | undefined;
    server.use(
      http.put(base + '/api/auth/roles/:id', async ({ request, params }) => {
        seen = { path: String(params.id), body: await request.json() };
        return HttpResponse.json({ id: params.id, name: '夜班' });
      }),
    );
    await saveRole(
      {
        id: 'night',
        name: '夜班',
        builtIn: false,
        admin: false,
        grants: { hvac: ['view'], power: [] },
        switches: [],
        devices: { e1: [] },
      },
      client,
    );
    expect(seen).toEqual({
      path: 'night',
      body: {
        name: '夜班',
        subsystems: [{ id: 'hvac', actions: ['view'] }],
        devices: [{ equipmentId: 'e1', actions: [] }],
        switches: [],
      },
    });
  });

  it('刪除仍在使用的角色為 ConflictError', async () => {
    server.use(
      http.delete(
        base + '/api/auth/roles/night',
        () => new HttpResponse(null, { status: 409 }),
      ),
    );
    await expect(deleteRole('night', client)).rejects.toBeInstanceOf(
      ConflictError,
    );
  });
});
