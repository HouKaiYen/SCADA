import assert from 'node:assert/strict';
import { addConnection, addModule, startSlave, waitFor } from './modbus-slave.mjs';

// OpenSpec add-communication-status-page / 通訊狀態頁：停用與恢復、狀態讀取與異常原因。
export async function verifyCommunicationStatus(client, url, administrator) {
  const users = await verifySwitches(client, url, administrator);
  await verifyDisabledPolling(client, url, administrator);
  return users;
}

async function verifySwitches(client, url, administrator) {
  const json = (cookie) => ({ Cookie: cookie, 'Content-Type': 'application/json' });
  const call = (cookie, method, path, body) => fetch(url + path, {
    method, headers: cookie ? json(cookie) : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const signIn = async (username, password, role) => {
    assert.equal((await call(administrator, 'POST', '/api/accounts', { username, password, role })).status, 201);
    const response = await call('', 'POST', '/api/sessions', { username, password });
    assert.equal(response.status, 204, username + ' ' + await response.clone().text());
    return response.headers.get('set-cookie').split(';')[0];
  };
  const operator = await signIn('status-operator', 'StatusOperator2026!', 'operator');
  const viewer = await signIn('status-viewer', 'StatusViewer2026!', 'viewer');

  // 一條連線與兩個模組（位址不會有人接聽，內容只用來測啟用旗標）
  const { rows: [link] } = await client.query(`
    INSERT INTO scada_modbus_connections (id, transport, host, port, timeout_ms, retries)
    VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', 1, 100, 0) RETURNING id`);
  const modules = [];
  for (const unit of [1, 2]) {
    const { rows: [module] } = await client.query(`
      WITH device AS (
        INSERT INTO scada_devices (category_code, name, protocol)
        VALUES ('communication-module', $3, 'modbus') RETURNING id
      )
      INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id)
      SELECT id, $1, 'tcp', $2 FROM device RETURNING device_id AS id`, [link.id, unit, `狀態測試模組 ${unit}`]);
    modules.push(module.id);
  }
  const flags = async () => (await client.query(`
    SELECT (SELECT enabled FROM scada_modbus_connections WHERE id = $1) AS connection,
      (SELECT enabled FROM scada_modbus_devices WHERE device_id = $2) AS module`, [link.id, modules[0]])).rows[0];

  assert.deepEqual(await flags(), { connection: true, module: true }, '新建的連線與模組預設啟用');

  // 停用模組：200，回傳更新後的模組，稽核為「模組停用」
  const disabled = await call(operator, 'PATCH', `/api/communication-status/modules/${modules[0]}`, { enabled: false });
  assert.equal(disabled.status, 200);
  assert.equal((await disabled.json()).enabled, false);
  assert.deepEqual(await flags(), { connection: true, module: false });
  const repeated = await call(operator, 'PATCH', `/api/communication-status/modules/${modules[0]}`, { enabled: false });
  assert.equal(repeated.status, 200, '重複停用冪等');
  assert.equal((await call(administrator, 'PATCH', `/api/communication-status/modules/${modules[0]}`, { enabled: true })).status, 200);
  assert.deepEqual(await flags(), { connection: true, module: true });

  // 停用連線
  const connection = await call(administrator, 'PATCH', `/api/communication-status/connections/${link.id}`, { enabled: false });
  assert.equal(connection.status, 200);
  assert.equal((await connection.json()).enabled, false);
  assert.deepEqual(await flags(), { connection: false, module: true });

  // 修改連線設定不會把停用狀態蓋回啟用
  const current = (await (await call(administrator, 'GET', '/api/acquisition/connections')).json()).find(item => item.id === link.id);
  assert.equal((await call(administrator, 'PUT', `/api/acquisition/connections/${link.id}`,
    { ...current, timeoutMs: 200 })).status, 200);
  assert.deepEqual(await flags(), { connection: false, module: true }, 'PUT 設定不改啟用旗標');
  assert.equal((await call(administrator, 'PATCH', `/api/communication-status/connections/${link.id}`, { enabled: true })).status, 200);

  // 權限與驗證
  assert.equal((await call(viewer, 'PATCH', `/api/communication-status/connections/${link.id}`, { enabled: false })).status, 403);
  assert.equal((await call(viewer, 'PATCH', `/api/communication-status/modules/${modules[0]}`, { enabled: false })).status, 403);
  assert.equal((await call('', 'PATCH', `/api/communication-status/modules/${modules[0]}`, { enabled: false })).status, 401);
  assert.deepEqual(await flags(), { connection: true, module: true }, '被拒絕時資料不變');
  const random = '00000000-0000-4000-8000-000000000001';
  assert.equal((await call(administrator, 'PATCH', `/api/communication-status/modules/${random}`, { enabled: false })).status, 404);
  assert.equal((await call(administrator, 'PATCH', `/api/communication-status/connections/${random}`, { enabled: false })).status, 404);
  assert.equal((await call(administrator, 'PATCH', `/api/communication-status/modules/${modules[0]}`, {})).status, 400);
  assert.equal((await call(administrator, 'PATCH', `/api/communication-status/modules/${modules[0]}`, { enabled: 'no' })).status, 400);
  console.log('PASS: communication-status / connections and modules can be disabled and restored by control users');

  const audit = await (await call(administrator, 'GET', '/api/audit?limit=200')).json();
  for (const [operation, outcome] of [['acquisition.module.disable', '200'], ['acquisition.module.enable', '200'],
    ['acquisition.connection.disable', '200'], ['acquisition.connection.enable', '200'],
    ['acquisition.connection.availability', '403'], ['acquisition.module.disable', '404']]) {
    assert.ok(audit.some(event => event.operation === operation && event.outcome === outcome), `${operation} ${outcome}`);
  }
  console.log('PASS: communication-status / switching is recorded in the audit log');
  return { operator, viewer, link: link.id, modules };
}

async function verifyDisabledPolling(client, url, administrator) {
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const patch = (kind, id, enabled) => fetch(`${url}/api/communication-status/${kind}/${id}`, {
    method: 'PATCH', headers, body: JSON.stringify({ enabled }),
  });
  const latest = async (point) => {
    const response = await fetch(`${url}/api/points/${point}/latest`, { headers });
    return response.ok ? response.json() : null;
  };
  const quality = async (points) => (await Promise.all(points.map(latest))).map(sample => sample?.quality ?? null);
  const slave = await startSlave((unit, address) => unit * 100 + address);
  try {
    const link = await addConnection(client, slave.port);
    const meter = await addModule(client, link, 1, '停用測試電表', [0, 1]);
    const io = await addModule(client, link, 2, '停用測試 IO', [0]);
    const all = [...meter.points, ...io.points];
    await waitFor(async () => (await quality(all)).every(item => item === 'good'), '三個點位通訊正常');

    // 停用模組：只停止該站號，點位品質為已停用，值為空
    assert.equal((await patch('modules', meter.id, false)).status, 200);
    await waitFor(async () => (await quality(meter.points)).every(item => item === 'disabled'), '電表點位已停用');
    assert.equal((await latest(meter.points[0])).value, null);
    assert.deepEqual(await quality(io.points), ['good'], '其他模組不受影響');
    const frozen = slave.requests.filter(request => request.unit === 1).length;
    await new Promise(resolve => setTimeout(resolve, 2500));
    assert.equal(slave.requests.filter(request => request.unit === 1).length, frozen, '停用的模組不再被讀取');
    assert.ok(slave.requests.filter(request => request.unit === 2).length > 0);

    // 恢復模組
    assert.equal((await patch('modules', meter.id, true)).status, 200);
    await waitFor(async () => (await quality(meter.points)).every(item => item === 'good'), '電表點位恢復讀取');
    assert.equal((await latest(meter.points[1])).value, 101);

    // 停用連線：其下全部模組停止讀取
    assert.equal((await patch('connections', link, false)).status, 200);
    await waitFor(async () => (await quality(all)).every(item => item === 'disabled'), '連線下全部點位已停用');
    const stopped = slave.requests.length;
    await new Promise(resolve => setTimeout(resolve, 2500));
    assert.equal(slave.requests.length, stopped, '停用的連線不再被讀取');
    assert.equal((await patch('connections', link, true)).status, 200);
    await waitFor(async () => (await quality(all)).every(item => item === 'good'), '連線恢復後重新讀取');
    console.log('PASS: communication-status / disabled modules and connections stop polling and report disabled quality');
  } finally {
    await slave.close();
  }
}
