import assert from 'node:assert/strict';

// OpenSpec access-and-licensing / 安裝後首次管理員登入、帳號與權限驗收.
export async function verifyAccounts(url) {
  const routes = {
    login: ['POST', '/api/sessions'],
    permissions: ['GET', '/api/sessions/current'],
    'initial-password': ['PUT', '/api/sessions/current/password'],
    accounts: [undefined, '/api/accounts'],
  };
  const send = (name, body, cookie) =>
    fetch(url + routes[name][1], {
      method: routes[name][0] ?? (body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const temporary = { username: 'admin', password: 'admin' };
  const firstLogin = await send('login', temporary);
  assert.equal(firstLogin.status, 204);
  const initialCookie = firstLogin.headers.get('set-cookie').split(';')[0];
  const { expiresInSeconds, ...permissions } = await (await send('permissions', undefined, initialCookie)).json();
  assert.deepEqual(permissions, {
    username: 'admin', control: true, import: true, passwordChangeRecommended: true, viewOnly: false,
  });
  assert.ok(expiresInSeconds > 8 * 60 * 60 - 60 && expiresInSeconds <= 8 * 60 * 60, '登入期限 8 小時');
  assert.equal((await fetch(url + '/api/alarms?state=active', { headers: { Cookie: initialCookie } })).status, 200);

  async function permissionsOf(cookie) {
    const { expiresInSeconds, viewOnly, ...permissions } = await (await send('permissions', undefined, cookie)).json();
    assert.equal(viewOnly, false);
    assert.ok(expiresInSeconds > 0);
    return permissions;
  }

  const passwords = [crypto.randomUUID(), crypto.randomUUID()];
  const passwordChanges = await Promise.all(passwords.map((newPassword) =>
    send('initial-password', { currentPassword: temporary.password, newPassword }),
  ));
  const winner = passwordChanges.findIndex((response) => response.status === 204);
  assert.notEqual(winner, -1);
  assert.ok([401, 409].includes(passwordChanges[1 - winner].status));
  const password = passwords[winner];
  assert.equal((await send('login', temporary)).status, 401);
  assert.equal((await send('permissions', undefined, initialCookie)).status, 401);
  const adminLogin = await send('login', { username: 'admin', password });
  assert.equal(adminLogin.status, 204);
  const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0];
  // 舊的動詞式路徑已移除
  assert.equal((await fetch(url + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(temporary),
  })).status, 404);
  assert.equal((await fetch(url + '/api/auth/logout', { method: 'POST', headers: { Cookie: adminCookie } })).status, 404);
  // design.md 對照表中其餘改名前的路徑也一併移除（404，或同路徑只剩其他方法時 405）
  const oldPaths = [
    '/api/auth/permissions', '/api/auth/accounts', '/api/auth/accounts/admin/role', '/api/auth/roles',
    '/api/auth/roles/engineer', '/api/auth/capabilities', '/api/auth/initial-password', '/api/points/activation',
    '/api/points/decoding/preview', '/api/alarms/00000000-0000-0000-0000-000000000001/event',
  ];
  for (const path of oldPaths) {
    for (const method of ['GET', 'POST', 'PUT']) {
      const status = (await fetch(url + path, {
        method, headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
        body: method === 'GET' ? undefined : '{}',
      })).status;
      assert.ok([404, 405].includes(status), `${method} ${path} 應已移除，實際 ${status}`);
    }
  }
  // 登入與登出：登入後可讀目前工作階段，登出後同一 Cookie 不能再用
  const session = await fetch(url + '/api/sessions/current', { headers: { Cookie: adminCookie } });
  assert.equal(session.status, 200);
  assert.equal((await session.json()).username, 'admin');
  const ending = await send('login', { username: 'admin', password });
  const endingCookie = ending.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(url + '/api/sessions/current', { method: 'DELETE', headers: { Cookie: endingCookie } })).status, 204);
  assert.equal((await fetch(url + '/api/sessions/current', { headers: { Cookie: endingCookie } })).status, 401);
  assert.equal((await fetch(url + '/api/accounts', { headers: { Cookie: endingCookie } })).status, 401);
  assert.equal((await (await send('permissions', undefined, adminCookie)).json()).passwordChangeRecommended, false);

  const reader = { username: 'reader', password: crypto.randomUUID() };
  const duplicate = await Promise.all([
    send('accounts', { ...reader, role: 'viewer' }, adminCookie),
    send('accounts', { ...reader, role: 'viewer' }, adminCookie),
  ]);
  assert.deepEqual(duplicate.map((response) => response.status).sort(), [201, 409]);
  const readerLogin = await send('login', reader);
  assert.equal(readerLogin.status, 204);
  const readerCookie = readerLogin.headers.get('set-cookie').split(';')[0];
  assert.deepEqual(await permissionsOf(readerCookie), {
    username: 'reader',
    control: false,
    import: false,
    passwordChangeRecommended: false,
  });
  assert.equal((await send('accounts', { ...reader, role: 'administrator' }, readerCookie)).status, 403);

  // 初始帳號為工程人員：可管理帳號與角色；管理員是受限角色，不能管理帳號、角色與工程設定
  const capabilities = (cookie) => fetch(url + '/api/capabilities', { headers: { Cookie: cookie } });
  assert.equal((await (await capabilities(adminCookie)).json()).roleId, 'engineer');
  assert.equal((await (await capabilities(adminCookie)).json()).manageRoles, true);
  const manager = { username: 'manager', password: crypto.randomUUID() };
  assert.equal((await send('accounts', { ...manager, role: 'administrator' }, adminCookie)).status, 201);
  const managerCookie = (await send('login', manager)).headers.get('set-cookie').split(';')[0];
  assert.deepEqual(await permissionsOf(managerCookie), {
    username: 'manager', control: true, import: false, passwordChangeRecommended: false,
  });
  assert.equal((await (await capabilities(managerCookie)).json()).manageRoles, false);
  assert.equal((await send('accounts', { ...reader, username: 'other', role: 'viewer' }, managerCookie)).status, 403);
  assert.equal((await fetch(url + '/api/roles', { headers: { Cookie: managerCookie } })).status, 403);

  // 工程人員可列出帳號（不含密碼資料）；其他角色被拒
  const list = (cookie) => fetch(url + '/api/accounts', { headers: { Cookie: cookie } });
  assert.equal((await list(managerCookie)).status, 403);
  assert.equal((await list(readerCookie)).status, 403);
  const accounts = await (await list(adminCookie)).json();
  assert.deepEqual(accounts.map((item) => [item.username, item.roleId, item.mustChange]),
    [['admin', 'engineer', false], ['manager', 'administrator', false], ['reader', 'viewer', false]]);
  assert.ok(accounts.every((item) => Object.keys(item).sort().join() === 'mustChange,roleId,username'));
  assert.equal((await fetch(url + '/api/licensing/status', { headers: { Cookie: managerCookie } })).status, 403);
  return async () => {
    assert.equal((await send('login', temporary)).status, 401);
    const login = await send('login', { username: 'admin', password });
    assert.equal(login.status, 204);
    console.log('PASS: access-and-licensing / 安裝後首次管理員登入、帳號與權限驗收');
    return login.headers.get('set-cookie').split(';')[0];
  };
}
