import assert from 'node:assert/strict';

export async function verifyAudit(url, administrator) {
  const path = url + '/api/audit';
  const headers = { Cookie: administrator };
  assert.equal((await fetch(path)).status, 401);
  const login = await fetch(url + '/api/auth/login', {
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
  assert.equal((await fetch(url + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'control-viewer', password: 'wrong-password-value' }),
  })).status, 401);
  const response = await fetch(path + '?limit=200', { headers });
  assert.equal(response.status, 200);
  const events = await response.json();
  for (const [operation, outcome] of [
    ['account.login', '401'],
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
  console.log('PASS: cross-module audit / protected read access, no mutation route and operation outcomes');
}
