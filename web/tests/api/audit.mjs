import assert from 'node:assert/strict';

export async function verifyAudit(url, administrator, client) {
  const path = url + '/api/audit';
  const headers = { Cookie: administrator };
  assert.equal((await fetch(path)).status, 401);
  const login = await fetch(url + '/api/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'control-viewer', password: 'ControlViewer2026!' }),
  });
  assert.equal(login.status, 204);
  const viewer = { Cookie: login.headers.get('set-cookie').split(';')[0] };
  assert.equal((await fetch(path, { headers: viewer })).status, 403);
  assert.equal((await fetch(path, { method: 'DELETE', headers: viewer })).status, 405);
  assert.equal((await fetch(path, { method: 'DELETE', headers })).status, 405);
  assert.equal((await fetch(path + '?limit=201', { headers })).status, 400);

  // 稽核查詢只看最近 200 筆，先送出一次登入失敗，確認被拒的登入也有紀錄
  assert.equal((await fetch(url + '/api/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'control-viewer', password: 'wrong-password-value' }),
  })).status, 401);
  const response = await fetch(path + '?limit=200', { headers });
  assert.equal(response.status, 200);
  const events = await response.json();
  for (const [operation, outcome] of [
    ['session.create', '401'],
    ['account.create', '201'],
    ['licensing.import', '200'],
    ['point.activation', '200'],
    ['point.rebind', '200'],
    ['role.assign', '200'],
    ['role.save', '200'],
    ['graphics.backup-export', '200'],
    ['graphics.backup-restore', '200'],
    ['graphics.backup-restore', '400'],
    ['graphics.bundle-export', '200'],
    ['graphics.bundle-restore', '200'],
    ['control.interlock-settings', '200'],
    ['control.execute', 'written'],
  ]) {
    assert.ok(events.some(event => event.operation === operation && event.outcome === outcome), operation);
  }
  assert.ok(events.some(event => event.operation === 'control.execute'
    && event.source === 'Interlock' && event.feedback === 'confirmed'));
  assert.ok(!JSON.stringify(events).includes('ControlViewer2026!'));
  await verifyLoginRecords(url, client);
  await verifyLoginTrace(url, headers);
  await verifyCategoryFilter(url, headers);
  console.log('PASS: login-audit / source ip, user agent, typed account and no password in the record');
  console.log('PASS: cross-module audit / protected read access, no mutation route and operation outcomes');
}

// 規格 login-audit：「成功登入」「密碼錯誤」。以資料庫列檢查來源 IP、User-Agent 與帳號；
// 來源 IP 取自連線位址（轉發標頭由入口檢查拒絕，不會進到稽核）。
async function verifyLoginRecords(url, client) {
  const agent = 'BddBrowser/1.0 (login-audit)';
  const login = (username, password, userAgent) => fetch(url + '/api/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': userAgent },
    body: JSON.stringify({ username, password }),
  });
  const rows = async userAgent => (await client.query(
    'SELECT * FROM scada_audit_events WHERE "Operation" = $1 AND "UserAgent" = $2 ORDER BY "OccurredAt"',
    ['session.create', userAgent])).rows;

  assert.equal((await login('control-viewer', 'ControlViewer2026!', agent)).status, 204);
  const [success] = await rows(agent);
  assert.equal(success.Actor, 'control-viewer');
  assert.equal(success.StatusCode, 204);
  assert.ok(success.SourceIp, '成功登入要記錄來源 IP');
  assert.equal(success.UserAgent, agent);

  // 規格「主動登出」：登出寫入 session.delete，含帳號、來源 IP 與瀏覽器
  const cookie = (await login('control-viewer', 'ControlViewer2026!', agent)).headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(url + '/api/sessions/current', {
    method: 'DELETE', headers: { Cookie: cookie, 'User-Agent': agent } })).status, 204);
  const { rows: [logout] } = await client.query(
    'SELECT * FROM scada_audit_events WHERE "Operation" = $1 AND "UserAgent" = $2', ['session.delete', agent]);
  assert.equal(logout.Actor, 'control-viewer');
  assert.equal(logout.StatusCode, 204);
  assert.ok(logout.SourceIp);

  // 伺服器啟動寫入 session.reset；初始密碼更換使舊工作階段失效時寫入 session.revoke 並註明原因
  assert.ok((await client.query('SELECT 1 FROM scada_audit_events WHERE "Operation" = $1', ['session.reset'])).rowCount >= 1);
  const { rows: revoked } = await client.query(
    'SELECT "Actor", "Target" FROM scada_audit_events WHERE "Operation" = $1', ['session.revoke']);
  assert.ok(revoked.some(row => row.Actor === 'admin' && row.Target === 'initial-password-changed'));

  const secret = 'Wrong-Secret-Password-9';
  const failedAgent = 'BddBrowser/1.0 (login-failed)';
  assert.equal((await login('typed-unknown-user', secret, failedAgent)).status, 401);
  const [failed] = await rows(failedAgent);
  assert.equal(failed.Actor, 'typed-unknown-user', '帳號不存在時照實記錄輸入的帳號');
  assert.equal(failed.StatusCode, 401);
  assert.ok(!JSON.stringify(failed).includes(secret), '紀錄不得含密碼');

  const longAgent = 'L'.repeat(600);
  assert.equal((await login('control-viewer', secret, longAgent)).status, 401);
  const [truncated] = (await client.query(
    'SELECT "UserAgent" FROM scada_audit_events WHERE "Operation" = $1 AND "UserAgent" LIKE $2', ['session.create', 'LLLL%'])).rows;
  assert.equal(truncated.UserAgent.length, 512);
}

// 規格「追查某次登入」：依時間區間與帳號篩選，列出登入與登出及各自的來源 IP 與瀏覽器
async function verifyLoginTrace(url, headers) {
  const agent = 'BddBrowser/2.0 (trace)';
  const from = new Date(Date.now() - 1000).toISOString();
  const login = await fetch(url + '/api/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': agent },
    body: JSON.stringify({ username: 'control-viewer', password: 'ControlViewer2026!' }),
  });
  assert.equal(login.status, 204);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(url + '/api/sessions/current', {
    method: 'DELETE', headers: { Cookie: cookie, 'User-Agent': agent } })).status, 204);
  const to = new Date(Date.now() + 1000).toISOString();
  const query = params => fetch(url + '/api/audit?limit=200&' + new URLSearchParams(params), { headers });
  const response = await query({ actor: 'control-viewer', from, to });
  assert.equal(response.status, 200);
  const events = await response.json();
  assert.ok(events.length >= 2 && events.every(event => event.actor === 'control-viewer'));
  for (const operation of ['session.create', 'session.delete']) {
    const event = events.find(item => item.operation === operation && item.userAgent === agent);
    assert.ok(event, operation);
    assert.ok(event.sourceIp, operation + ' 要有來源 IP');
  }
  const created = await (await query({ actor: 'control-viewer', from, to, operation: 'session.create' })).json();
  assert.ok(created.length >= 1 && created.every(event => event.operation === 'session.create'));
  assert.deepEqual(await (await query({ actor: 'nobody-here', from, to })).json(), []);
  assert.equal((await query({ from: to, to: from })).status, 400);
}

// 規格 login-audit「速率限制」：被限流的登入嘗試也記錄輸入的帳號與 429，且不含密碼。
export async function verifyThrottledLoginAudit(client, username, secret) {
  let rows = [];
  for (let attempt = 0; attempt < 20 && rows.length === 0; attempt++) {
    rows = (await client.query(
      'SELECT * FROM scada_audit_events WHERE "Operation" = $1 AND "StatusCode" = 429 AND "Actor" = $2',
      ['session.create', username])).rows;
    if (rows.length === 0) await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(rows.length >= 1, '被速率限制的登入要記錄輸入的帳號與 429');
  assert.ok(!JSON.stringify(rows).includes(secret), '紀錄不得含密碼');
  const { rowCount } = await client.query(
    'SELECT 1 FROM scada_audit_events WHERE "Operation" = $1 AND "StatusCode" = 429 AND "Actor" = $2',
    ['session.create', 'anonymous']);
  assert.equal(rowCount, 0, '被限流的登入不應記成 anonymous');
  console.log('PASS: login-audit / rate-limited attempts record the typed account and status 429');
}

// 規格 operation-log「依分類查詢」：category=session 只回登入類，category=config 排除登入類與控制命令，其他值為 400。
async function verifyCategoryFilter(url, headers) {
  const query = params => fetch(url + '/api/audit?' + new URLSearchParams(params), { headers });
  const session = await (await query({ limit: 200, category: 'session' })).json();
  assert.ok(session.length > 0 && session.every(event => event.operation.startsWith('session.')));
  const config = await (await query({ limit: 200, category: 'config' })).json();
  assert.ok(config.length > 0);
  assert.ok(config.every(event => !event.operation.startsWith('session.') && event.operation !== 'control.execute'));
  assert.ok(config.some(event => event.operation === 'account.create'));
  // 與操作篩選並用時兩個條件都要符合
  assert.deepEqual(await (await query({ category: 'session', operation: 'account.create' })).json(), []);
  assert.deepEqual(await (await query({ category: 'config', operation: 'control.execute' })).json(), []);
  assert.equal((await query({ category: 'unknown' })).status, 400);
  console.log('PASS: operation-log / server-side category filter separates login, config and control records');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'audit',
  order: 140,
  run: async ({ url, administrator, client }) => {
    await verifyAudit(url, administrator, client);
  },
};
