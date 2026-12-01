import assert from 'node:assert/strict';

// OpenSpec access-and-licensing / 安裝後首次管理員登入、帳號與權限驗收.
export async function verifyAccounts(url) {
  const send = (path, body, cookie) =>
    fetch(url + '/api/auth/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const temporary = { username: 'admin', password: 'admin' };
  const firstLogin = await send('login', temporary);
  assert.equal(firstLogin.status, 428);
  assert.equal(firstLogin.headers.get('set-cookie'), null);

  const password = crypto.randomUUID();
  assert.equal(
    (await send('initial-password', { currentPassword: temporary.password, newPassword: password })).status,
    204,
  );
  assert.equal((await send('login', temporary)).status, 401);
  const adminLogin = await send('login', { username: 'admin', password });
  assert.equal(adminLogin.status, 204);
  const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0];

  const reader = { username: 'reader', password: crypto.randomUUID() };
  assert.equal((await send('accounts', { ...reader, role: 'viewer' }, adminCookie)).status, 201);
  const readerLogin = await send('login', reader);
  assert.equal(readerLogin.status, 204);
  const readerCookie = readerLogin.headers.get('set-cookie').split(';')[0];
  assert.deepEqual(await (await send('permissions', undefined, readerCookie)).json(), {
    control: false,
    import: false,
  });
  assert.equal((await send('accounts', { ...reader, role: 'administrator' }, readerCookie)).status, 403);
  return async () => {
    assert.equal((await send('login', temporary)).status, 401);
    const login = await send('login', { username: 'admin', password });
    assert.equal(login.status, 204);
    console.log('PASS: access-and-licensing / 安裝後首次管理員登入、帳號與權限驗收');
    return login.headers.get('set-cookie').split(';')[0];
  };
}
