import assert from 'node:assert/strict';

// 請求綁定、授權與錯誤契約（api-architecture）。
export async function verifyApiContract(url, administrator) {
  const headers = { Cookie: administrator };
  const unauthorized = await fetch(url + '/api/subsystem-graphics/hvac/settings');
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.headers.get('location'), null);
  for (const path of [
    '/api/alarms?limit=invalid',
    '/api/alarms?limit=',
    '/api/alarms?limit=1&limit=2',
    '/api/reliability/equipment/00000000-0000-0000-0000-000000000000/report',
  ]) {
    const invalid = await fetch(url + path, { headers });
    assert.equal(invalid.status, 400);
    assert.equal(await invalid.text(), '');
  }
  const malformed = await fetch(url + '/api/roles/contract', {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: '{',
  });
  assert.equal(malformed.status, 400);
  assert.equal(await malformed.text(), '');
  const unsupported = await fetch(url + '/api/roles/contract', {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'text/plain' },
    body: '{}',
  });
  assert.equal(unsupported.status, 415);
  assert.equal(await unsupported.text(), '');
  // 規格「呼叫已移除的 API」：點位與警報設定只由設備點位與警報群組修改
  const point = '/api/points/' + crypto.randomUUID();
  for (const [method, path] of [
    ['PATCH', '/api/points'], ['PUT', point + '/binding'], ['PUT', point + '/binding/modbus'], ['PUT', point + '/binding/bacnet'],
    ['PUT', point + '/decoding'], ['GET', point + '/references'], ['POST', '/api/point-binding-imports'],
    ['POST', '/api/point-decoding-previews'], ['POST', '/api/alarm-rules'], ['GET', '/api/alarm-source-points'],
    ['POST', '/api/equipment/' + crypto.randomUUID() + '/point-previews'], ['GET', '/api/energy' + point.slice(4) + '/usage'],
    ['POST', '/api/energy/demand-shedding/previews'], ['POST', '/api/energy/demand-shedding/runs'],
  ]) {
    const { status } = await fetch(url + path, {
      method, headers: { ...headers, 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : '{}',
    });
    assert.ok([404, 405].includes(status), `${method} ${path} 應已移除，實際 ${status}`);
  }
  assert.equal((await fetch(url + '/openapi/v1.json', { headers })).status, 404, '正式環境不公開 OpenAPI 文件');
  console.log('PASS: api-architecture / request binding, authorization and error contract');
}

export const scenario = {
  name: 'api-contract',
  order: 10,
  run: ({ url, administrator }) => verifyApiContract(url, administrator),
};
