import assert from 'node:assert/strict';

// 規格 system-settings、tray-icon：主機詳細資訊（本機免登入讀取）。
async function verifySystemHost({ url, administrator, client }) {
  const api = (path, cookie = administrator, method = 'GET', body) => fetch(url + path, {
    method, headers: { ...(cookie ? { Cookie: cookie } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  for (const cookie of ['', administrator]) {
    const response = await api('/api/host-status', cookie);
    assert.equal(response.status, 200, await response.clone().text());
    const host = await response.json();
    assert.deepEqual(Object.keys(host).sort(), ['externalAddress', 'installed', 'internalAddresses', 'license', 'port',
      'running', 'scheme', 'startedAt', 'startsAtBoot', 'version']);
    assert.equal(typeof host.version, 'string');
    assert.ok(host.version.length > 0, host.version);
    // 測試伺服器只監聽本機，也不是安裝版
    assert.deepEqual([host.installed, host.running, host.internalAddresses, host.externalAddress, host.scheme, host.port,
      host.startsAtBoot], [false, true, [], null, 'http', Number(new URL(url).port), true]);
    assert.ok(Date.parse(host.startedAt) <= Date.now(), host.startedAt);
    assert.deepEqual(Object.keys(host.license).sort(), ['isTrial', 'pointLimit', 'trialSeconds', 'usedPoints']);
  }
  console.log('PASS: system-settings / 主機詳細資訊');

  await client.query("DELETE FROM scada_audit_events WHERE operation = 'startup-setting.update'");
  assert.equal((await api('/api/startup-setting', '', 'PUT', { startsAtBoot: false })).status, 401);
  assert.equal((await api('/api/startup-setting', administrator, 'PUT', {})).status, 400);
  const refused = await api('/api/startup-setting', administrator, 'PUT', { startsAtBoot: false });
  assert.equal(refused.status, 409, await refused.clone().text());
  assert.match((await refused.json()).detail, /安裝版/);
  const { rows } = await client.query(
    "SELECT status_code FROM scada_audit_events WHERE operation = 'startup-setting.update' ORDER BY occurred_at");
  assert.deepEqual(rows.map(row => row.status_code), [401, 400, 409]);
  console.log('PASS: system-settings / 非安裝版不可變更開機自動啟動');

  assert.equal((await api('/api/server-restarts', '', 'POST')).status, 401);
  const restart = await api('/api/server-restarts', administrator, 'POST');
  assert.equal(restart.status, 409, await restart.clone().text());
  assert.match((await restart.json()).detail, /安裝版/);
  assert.equal((await api('/api/health')).status, 200);
  console.log('PASS: system-settings / 非安裝版不可重新啟動');

  // 測試伺服器以強制結束重啟，先前的啟動沒有停止紀錄
  const recent = await (await api('/api/audit?category=system&limit=200')).json();
  for (const operation of ['server.start', 'server.abnormal-end']) {
    assert.ok(recent.some(entry => entry.operation === operation && entry.actor === 'system'), operation);
  }
  assert.ok(recent.every(entry => entry.outcome.startsWith('2')), '只列出成功的操作');
  console.log('PASS: system-settings / 最近操作');
}

export const scenario = {
  name: 'system-host',
  order: 1110,
  run: verifySystemHost,
};
