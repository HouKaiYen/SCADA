import assert from 'node:assert/strict';
import { unthrottled } from './role-fixtures.mjs';

// OpenSpec access-and-licensing / 管理員重設帳號密碼、帳號自行更換密碼.
export async function verifyPasswordReset(url, administrator, database) {
  const request = (path, cookie, method = 'GET', body) => fetch(url + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: body && JSON.stringify(body),
  });
  const cookieOf = (response) => response.headers.get('set-cookie').split(';')[0];
  const login = (password) => unthrottled(
    () => request('/api/sessions', undefined, 'POST', { username: 'reset-target', password }));
  const session = async (password) => {
    const response = await login(password);
    assert.equal(response.status, 204);
    return cookieOf(response);
  };
  const me = (cookie) => request('/api/sessions/current', cookie);
  const mustChange = async () => (await (await request('/api/accounts', administrator)).json())
    .find((item) => item.username === 'reset-target').mustChange;
  const reset = (password, cookie = administrator, username = 'reset-target') =>
    request(`/api/accounts/${username}/password`, cookie, 'PUT', { password });
  const change = (cookie, currentPassword, newPassword) => unthrottled(
    () => request('/api/sessions/current/password', cookie, 'PUT', { currentPassword, newPassword }));

  const original = 'OriginalSecret-2026';
  const temporary = 'TemporarySecret-2026';
  const chosen = 'ChosenSecret-2026';
  assert.equal((await request('/api/accounts', administrator, 'POST', {
    username: 'reset-target', password: original, role: 'operator',
  })).status, 201);
  const existing = await session(original);

  // 不符合規則、非工程人員、重設自己、不存在的帳號：拒絕且密碼與工作階段不變
  for (const password of ['short', ' '.repeat(12), 'x'.repeat(129)]) {
    assert.equal((await reset(password)).status, 400);
  }
  assert.equal((await reset(temporary, existing)).status, 403);
  assert.equal((await reset(temporary, '')).status, 401);
  assert.equal((await reset(temporary, administrator, 'admin')).status, 400);
  assert.equal((await reset(temporary, administrator, 'nobody')).status, 404);
  assert.equal((await me(existing)).status, 200);
  assert.equal(await mustChange(), false);

  // 重設：舊密碼與既有工作階段失效，下次登入提醒換密碼
  assert.equal((await reset(temporary, administrator, 'Reset-Target')).status, 204);
  assert.equal((await me(existing)).status, 401);
  assert.equal((await login(original)).status, 401);
  assert.equal(await mustChange(), true);
  const first = await session(temporary);
  const other = await session(temporary);
  assert.equal((await (await me(first)).json()).passwordChangeRecommended, true);

  // 自行換密：目前密碼錯誤、新密碼不合規則或與目前相同都被拒
  assert.equal((await change(first, 'WrongSecret-2026', chosen)).status, 401);
  assert.equal((await change(first, temporary, 'short')).status, 400);
  assert.equal((await change(first, temporary, temporary)).status, 400);
  assert.equal(await mustChange(), true);

  // 成功後標記移除、目前工作階段保留、其他失效
  const changed = await change(first, temporary, chosen);
  assert.equal(changed.status, 204);
  const current = cookieOf(changed);
  const after = await (await me(current)).json();
  assert.equal(after.passwordChangeRecommended, false);
  assert.equal(after.username, 'reset-target');
  assert.equal((await me(other)).status, 401);
  assert.equal((await login(temporary)).status, 401);
  assert.equal(await mustChange(), false);
  await session(chosen);

  // 稽核：成功與被拒都有紀錄，且不含任何密碼
  const events = (await database.query('SELECT * FROM scada_audit_events WHERE operation LIKE $1', ['account.password%'])).rows;
  const statuses = (operation, actor) => events.filter((item) => item.operation === operation && item.actor === actor)
    .map((item) => item.status_code);
  assert.ok(statuses('account.password-reset', 'reset-target').includes(403));
  assert.ok(statuses('account.password-reset', 'admin').includes(204));
  assert.ok(events.some((item) => item.operation === 'account.password-reset' && item.status_code === 204 && item.target === 'reset-target'));
  assert.ok(statuses('account.password-change', 'reset-target').includes(204));
  assert.ok(statuses('account.password-change', 'reset-target').includes(401));
  const recorded = JSON.stringify(events);
  for (const secret of [original, temporary, chosen]) assert.ok(!recorded.includes(secret));
  console.log('PASS: access-and-licensing / 管理員重設帳號密碼、帳號自行更換密碼');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'password-reset',
  seconds: 60,
  order: 9500, // 會送出多次帳密請求，排在最後以免占用其他情境的每分鐘登入次數
  run: async ({ url, administrator, client }) => {
    await verifyPasswordReset(url, administrator, client);
  },
};
