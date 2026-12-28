import assert from 'node:assert/strict';

// 規格 system-settings、tray-icon：主機詳細資訊（本機免登入讀取）。
async function verifySystemHost({ url, administrator }) {
  const api = (path, cookie = administrator, method = 'GET', body) => fetch(url + path, {
    method, headers: { ...(cookie ? { Cookie: cookie } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  for (const cookie of ['', administrator]) {
    const response = await api('/api/host-status', cookie);
    assert.equal(response.status, 200, await response.clone().text());
    const host = await response.json();
    assert.deepEqual(Object.keys(host).sort(), ['externalAddress', 'installed', 'internalAddresses', 'license', 'port',
      'running', 'scheme', 'startedAt', 'startsAtBoot']);
    // 測試伺服器只監聽本機，也不是安裝版
    assert.deepEqual([host.installed, host.running, host.internalAddresses, host.externalAddress, host.scheme, host.port,
      host.startsAtBoot], [false, true, [], null, 'http', Number(new URL(url).port), true]);
    assert.ok(Date.parse(host.startedAt) <= Date.now(), host.startedAt);
    assert.deepEqual(Object.keys(host.license).sort(), ['isTrial', 'pointLimit', 'trialSeconds', 'usedPoints']);
  }
  console.log('PASS: system-settings / 主機詳細資訊');
}

export const scenario = {
  name: 'system-host',
  order: 1100,
  run: verifySystemHost,
};
