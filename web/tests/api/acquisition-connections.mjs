import assert from 'node:assert/strict';

// OpenSpec add-communication-connections / 通訊連線、通訊模組與通訊位址（保存、驗證、權限、稽核）。
export async function verifyAcquisitionConnections(client, url, administrator) {
  const json = cookie => ({ Cookie: cookie, 'Content-Type': 'application/json' });
  const call = (cookie, method, path, body) => fetch(url + '/api/acquisition' + path, {
    method, headers: cookie ? json(cookie) : {}, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const get = async (cookie, path) => {
    const response = await call(cookie, 'GET', path);
    assert.equal(response.status, 200, path);
    return response.json();
  };
  const created = async (path, body, status = 201) => {
    const response = await call(administrator, 'POST', path, body);
    assert.equal(response.status, status, path + ' ' + JSON.stringify(body));
    return response.json();
  };
  /** 預期被拒：回傳狀態碼對應的內容（400 為欄位錯誤，409 為 code 與說明）。 */
  const refused = async (method, path, body, status) => {
    const response = await call(administrator, method, path, body);
    assert.equal(response.status, status, `${method} ${path} ${JSON.stringify(body)}`);
    assert.ok(response.headers.get('content-type').startsWith('application/problem+json'));
    return response.json();
  };
  const connections = () => get(administrator, '/connections');

  const operator = await (async () => {
    assert.equal((await fetch(url + '/api/accounts', {
      method: 'POST', headers: json(administrator),
      body: JSON.stringify({ username: 'comm-operator', password: 'CommOperator2026!', role: 'operator' }),
    })).status, 201);
    const response = await fetch(url + '/api/sessions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'comm-operator', password: 'CommOperator2026!' }),
    });
    return response.headers.get('set-cookie').split(';')[0];
  })();

  // 權限：未登入 401，操作員 403 且資料不變
  assert.equal((await call('', 'GET', '/connections')).status, 401);
  assert.equal((await call(operator, 'GET', '/connections')).status, 403);
  const tcpBody = { transport: 'tcp', host: '192.168.10.20', port: 502 };
  assert.equal((await call(operator, 'POST', '/connections', tcpBody)).status, 403);
  const before = (await connections()).length;

  // 新增 TCP 閘道與 RTU 匯流排，預設逾時 1000 ms、重試 1
  const gateway = await created('/connections', tcpBody);
  assert.deepEqual({ ...gateway, id: undefined }, {
    id: undefined, transport: 'tcp', host: '192.168.10.20', port: 502, serialPort: null, baudRate: null,
    dataBits: null, parity: null, stopBits: null, timeoutMs: 1000, retries: 1, roundPauseMs: 100, retryAfterSeconds: 10, requestPauseMs: 0, status: 'noData', modules: [],
  });
  const bus = await created('/connections', {
    transport: 'rtu', serialPort: 'COM3', baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1,
    timeoutMs: 3000, retries: 2,
  });
  assert.equal(bus.serialPort, 'COM3');
  assert.equal(bus.timeoutMs, 3000);
  assert.equal(bus.retries, 2);
  assert.equal(bus.roundPauseMs, 0, '序列線預設讀完立即再讀');
  assert.equal((await connections()).length, before + 2);
  console.log('PASS: communication / connections are saved with defaults and listed with status');

  // 前端自行產生的識別碼可直接使用（設備與點位引用位址時不需要等伺服器回覆），重複的識別碼 409
  const chosen = { connection: crypto.randomUUID(), module: crypto.randomUUID(), address: crypto.randomUUID() };
  const own = await created('/connections', { transport: 'tcp', host: '10.9.9.9', port: 502, id: chosen.connection });
  assert.equal(own.id, chosen.connection);
  assert.equal((await refused('POST', '/connections', { transport: 'tcp', host: '10.9.9.8', port: 502, id: chosen.connection }, 409)).code, 'duplicateId');
  const ownModule = await created(`/connections/${own.id}/modules`, { id: chosen.module, name: 'M', unitId: 1 });
  assert.equal(ownModule.id, chosen.module);
  assert.equal((await refused('POST', `/connections/${own.id}/modules`, { id: chosen.module, name: 'N', unitId: 2 }, 409)).code, 'duplicateId');
  assert.deepEqual(await created(`/modules/${ownModule.id}/addresses`, { rows: [{ id: chosen.address, address: '40001' }] }, 200), { added: 1, skipped: 0, errors: [] });
  assert.equal((await get(administrator, `/modules/${ownModule.id}/addresses`))[0].id, chosen.address);
  assert.equal((await refused('POST', `/modules/${ownModule.id}/addresses`, { rows: [{ id: chosen.address, address: '40002' }] }, 409)).code, 'duplicateId');
  assert.equal((await call(administrator, 'DELETE', `/addresses/${chosen.address}`)).status, 204);
  assert.equal((await call(administrator, 'DELETE', `/modules/${chosen.module}`)).status, 204);
  assert.equal((await call(administrator, 'DELETE', `/connections/${chosen.connection}`)).status, 204);

  // 各項驗證 400：欄位路徑與訊息
  const invalid = async (body, field, method = 'POST', path = '/connections') => {
    const problem = await refused(method, path, body, 400);
    assert.ok(problem.errors[field], `${field}: ` + JSON.stringify(problem.errors));
    return problem.errors[field][0];
  };
  assert.equal(await invalid({ ...tcpBody, host: ' ', port: 5020 }, 'host'), 'IP 不可空白');
  assert.equal(await invalid({ ...tcpBody, host: '10.0.0.1', port: 0 }, 'port'), '連接埠須為 1–65535 的整數');
  await invalid({ ...tcpBody, host: '10.0.0.1', port: 70000 }, 'port');
  assert.equal(await invalid({ ...tcpBody, host: '10.0.0.1', timeoutMs: 50 }, 'timeoutMs'), '逾時須為 100–10000 毫秒的整數');
  assert.equal(await invalid({ ...tcpBody, host: '10.0.0.1', retries: 6 }, 'retries'), '重試須為 0–5 次');
  for (const roundPauseMs of [-1, 70000]) {
    assert.equal(await invalid({ ...tcpBody, host: '10.0.0.1', roundPauseMs }, 'roundPauseMs'), '每輪間隔須為 0–60000 毫秒的整數');
  }
  const rtu = { transport: 'rtu', serialPort: 'COM4', baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1 };
  await invalid({ ...rtu, serialPort: 'ttyS0' }, 'serialPort');
  await invalid({ ...rtu, baudRate: 0 }, 'baudRate');
  await invalid({ ...rtu, parity: 'mark' }, 'parity');
  await invalid({ ...rtu, stopBits: 3 }, 'stopBits');
  await invalid({ ...rtu, dataBits: 7 }, 'dataBits');
  await invalid({ ...tcpBody, host: '10.0.0.1', transport: 'ftp' }, 'transport');
  assert.equal((await connections()).length, before + 2, '驗證失敗不寫入');

  // 重複 409：IP 與埠（忽略大小寫與前後空白）、序列埠
  const duplicate = await refused('POST', '/connections', { ...tcpBody, host: ' 192.168.10.20 ' }, 409);
  assert.equal(duplicate.code, 'duplicateConnection');
  assert.match(duplicate.detail, /192\.168\.10\.20:502/);
  assert.match((await refused('POST', '/connections', { ...rtu, serialPort: 'com3' }, 409)).detail, /COM3/);
  await created('/connections', { ...tcpBody, port: 503 });
  await created('/connections', { ...tcpBody, host: '192.168.10.31' });

  // 編輯：不可變更類型，不可改成重複
  const problem = await refused('PUT', `/connections/${gateway.id}`, { ...rtu }, 400);
  assert.deepEqual(problem.errors.transport, ['建立後不可變更通訊類型']);
  assert.equal((await refused('PUT', `/connections/${gateway.id}`, { ...tcpBody, port: 503 }, 409)).code,
    'duplicateConnection');
  const edited = await call(administrator, 'PUT', `/connections/${gateway.id}`, { ...tcpBody, timeoutMs: 2500, retries: 0 });
  assert.equal(edited.status, 200);
  assert.deepEqual([(await edited.json()).timeoutMs, (await get(administrator, '/connections')).find(c => c.id === gateway.id).retries], [2500, 0]);
  // 每輪間隔 0 照實儲存；沒有送出此欄位時保留原本的設定
  for (const body of [{ ...tcpBody, roundPauseMs: 0 }, { ...tcpBody, timeoutMs: 2500, retries: 0 }]) {
    assert.equal((await call(administrator, 'PUT', `/connections/${gateway.id}`, body)).status, 200);
    assert.equal((await connections()).find(item => item.id === gateway.id).roundPauseMs, 0);
  }
  // 斷線後多久再試與每次詢問間隔：未設定時用預設值，沒有送出時保留原本的設定
  const timing = async () => (({ retryAfterSeconds, requestPauseMs }) => [retryAfterSeconds, requestPauseMs])(
    (await connections()).find(item => item.id === gateway.id));
  assert.deepEqual(await timing(), [10, 0]);
  for (const body of [{ ...tcpBody, retryAfterSeconds: 30, requestPauseMs: 50 }, tcpBody]) {
    assert.equal((await call(administrator, 'PUT', `/connections/${gateway.id}`, body)).status, 200);
    assert.deepEqual(await timing(), [30, 50]);
  }
  await invalid({ ...tcpBody, host: '10.0.0.1', retryAfterSeconds: 0 }, 'retryAfterSeconds');
  await invalid({ ...tcpBody, host: '10.0.0.1', requestPauseMs: 5001 }, 'requestPauseMs');
  assert.equal((await call(administrator, 'PUT', `/connections/${crypto.randomUUID()}`, tcpBody)).status, 404);
  console.log('PASS: communication / connection validation 400, duplicates 409, type change 400');

  // 通訊模組：Unit ID 範圍、同連線不可重複
  const meter = await created(`/connections/${gateway.id}/modules`, { name: '電表 PM-01', unitId: 10 });
  assert.deepEqual({ ...meter, id: undefined }, { id: undefined, name: '電表 PM-01', templateName: null, unitId: 10, registerBlock: null, coilBlock: null, addressCount: 0, usedCount: 0, status: 'noData' });
  assert.match((await refused('POST', `/connections/${gateway.id}/modules`, { name: 'X', unitId: 10 }, 409)).detail,
    /Unit ID 10.*電表 PM-01/);
  const modules = async (connectionId) => (await connections()).find(item => item.id === connectionId).modules;
  assert.equal((await modules(gateway.id)).length, 1);
  for (const [body, field] of [[{ name: ' ', unitId: 1 }, 'name'], [{ name: 'X', unitId: 256 }, 'unitId'],
    [{ name: 'X', unitId: -1 }, 'unitId'], [{ name: 'X' }, 'unitId']]) {
    assert.ok((await refused('POST', `/connections/${gateway.id}/modules`, body, 400)).errors[field], field);
  }
  assert.equal((await created(`/connections/${gateway.id}/modules`, { name: '閘道本體', unitId: 0 })).unitId, 0, 'TCP 可用 0');
  assert.ok((await refused('POST', `/connections/${bus.id}/modules`, { name: 'X', unitId: 0 }, 400)).errors.unitId);
  assert.ok((await refused('POST', `/connections/${bus.id}/modules`, { name: 'X', unitId: 248 }, 400)).errors.unitId);
  const io = await created(`/connections/${bus.id}/modules`, { name: 'IO-B1A', unitId: 1 });
  assert.equal((await call(administrator, 'POST', `/connections/${crypto.randomUUID()}/modules`, { name: 'X', unitId: 1 })).status, 404);
  assert.equal((await call(operator, 'POST', `/connections/${bus.id}/modules`, { name: 'X', unitId: 2 })).status, 403);

  const renamed = await call(administrator, 'PUT', `/modules/${io.id}`, { name: 'IO-B1B', unitId: 5 });
  assert.equal(renamed.status, 200);
  assert.deepEqual([(await renamed.json()).unitId, (await modules(bus.id))[0].name], [5, 'IO-B1B']);
  // 一次讀取的數量：可調小（1 為逐一讀取），不填為預設值，超出協定上限拒絕
  const single = await call(administrator, 'PUT', `/modules/${io.id}`, { name: 'IO-B1B', unitId: 5, registerBlock: 1, coilBlock: 16 });
  assert.equal(single.status, 200);
  const blocks = async () => { const [module] = await modules(bus.id); return [module.registerBlock ?? null, module.coilBlock ?? null]; };
  assert.deepEqual(await blocks(), [1, 16]);
  const tooLarge = await refused('PUT', `/modules/${io.id}`, { name: 'IO-B1B', unitId: 5, registerBlock: 126, coilBlock: 0 }, 400);
  assert.ok(tooLarge.errors.registerBlock && tooLarge.errors.coilBlock);
  assert.equal((await call(administrator, 'PUT', `/modules/${io.id}`, { name: 'IO-B1B', unitId: 5 })).status, 200);
  assert.deepEqual(await blocks(), [null, null]);
  const second = await created(`/connections/${bus.id}/modules`, { name: 'IO-2', unitId: 6 });
  assert.equal((await refused('PUT', `/modules/${second.id}`, { name: 'IO-2', unitId: 5 }, 409)).code, 'duplicateUnitId');
  const device = await client.query(`
    SELECT d.category_code, d.protocol, m.unit_id, m.connection_id FROM scada_devices d
    JOIN scada_modbus_devices m ON m.device_id = d.id WHERE d.id = $1`, [io.id]);
  assert.deepEqual(device.rows, [{ category_code: 'communication-module', protocol: 'modbus', unit_id: 5, connection_id: bus.id }]);
  console.log('PASS: communication / modules validate Unit ID range and uniqueness, and unit changes keep the module');

  // 通訊位址：範圍、略過重複、錯誤列、預設不啟用
  const range = await created(`/modules/${io.id}/addresses`, { from: '00001', to: '00012', note: 'DO' }, 200);
  assert.deepEqual(range, { added: 12, skipped: 0, errors: [] });
  const overlap = await created(`/modules/${io.id}/addresses`, { from: '00010', to: '00014' }, 200);
  assert.deepEqual([overlap.added, overlap.skipped], [2, 3]);
  const protocol = await created(`/modules/${io.id}/addresses`, { from: '40001', to: '40002' }, 200);
  assert.equal(protocol.added, 2);
  const imported = await created(`/modules/${io.id}/addresses`, {
    rows: [{ address: '位址', note: '標題列略過' }, { address: '10001', note: 'DI1' }, { address: '10002' }, { address: 'DI0' }],
  }, 200);
  assert.deepEqual(imported, { added: 2, skipped: 0, errors: [{ line: 4, message: '位址「DI0」不正確' }] });
  for (const [body, field] of [[{ from: '00017', to: '10001' }, 'to'], [{ from: '00020', to: '00010' }, 'to'],
    [{ from: '00001', to: '00600' }, 'to'], [{ from: 'abc', to: 'abc' }, 'from']]) {
    assert.ok((await refused('POST', `/modules/${io.id}/addresses`, body, 400)).errors[field], JSON.stringify(body));
  }
  assert.equal((await call(operator, 'POST', `/modules/${io.id}/addresses`, { from: '00001', to: '00002' })).status, 403);
  const addresses = await get(administrator, `/modules/${io.id}/addresses`);
  assert.deepEqual(addresses.slice(0, 3).map(item => [item.ref, item.area, item.offset, item.enabled]),
    [['00001', 'coil', 0, false], ['00002', 'coil', 1, false], ['00003', 'coil', 2, false]]);
  assert.equal(addresses.length, 18);
  assert.deepEqual(addresses.slice(-4).map(item => item.ref), ['10001', '10002', '40001', '40002']);
  assert.equal(addresses[0].note, '', '範圍多筆時不帶備註');
  // 一次取回全部模組的位址：內容與逐一讀取相同，權限也相同
  await created(`/modules/${second.id}/addresses`, { from: '00001', to: '00001' }, 200);
  const everyAddress = await get(administrator, '/addresses');
  assert.deepEqual(everyAddress.filter(item => item.moduleId === io.id), addresses);
  assert.ok(new Set(everyAddress.map(item => item.moduleId)).size > 1, '包含其他模組的位址');
  const other = everyAddress.find(item => item.moduleId === second.id);
  assert.equal((await call(administrator, 'DELETE', `/addresses/${other.id}`)).status, 204);
  assert.equal((await call(operator, 'GET', '/addresses')).status, 403);
  assert.equal((await call('', 'GET', '/addresses')).status, 401);
  assert.equal(addresses.find(item => item.ref === '10001').note, 'DI1');
  const summary = (await modules(bus.id)).find(item => item.id === io.id);
  assert.deepEqual([summary.addressCount, summary.usedCount], [18, 0]);
  const note = await call(administrator, 'PATCH', `/addresses/${addresses[0].id}`, { note: '第一路' });
  assert.equal(note.status, 200);
  assert.equal((await get(administrator, `/modules/${io.id}/addresses`))[0].note, '第一路');
  const enabledRows = await client.query('SELECT count(*)::int AS count FROM scada_points WHERE enabled AND device_id = $1', [io.id]);
  assert.equal(enabledRows.rows[0].count, 0, '新位址預設不啟用');
  console.log('PASS: communication / address ranges, imports, skips and error rows');

  // 使用中不可刪除：位址、模組；連線仍有模組
  const used = addresses[1];
  await client.query('UPDATE scada_points SET enabled = true WHERE id = $1', [used.id]);
  assert.match((await refused('DELETE', `/addresses/${used.id}`, undefined, 409)).detail, /使用/);
  assert.equal(((await modules(bus.id)).find(item => item.id === io.id)).usedCount, 1);
  assert.match((await refused('DELETE', `/modules/${io.id}`, undefined, 409)).detail, /1 個位址/);
  assert.match((await refused('DELETE', `/connections/${bus.id}`, undefined, 409)).detail, /2 個通訊模組/);
  assert.equal((await call(operator, 'DELETE', `/addresses/${addresses[2].id}`)).status, 403);
  assert.equal((await get(administrator, `/modules/${io.id}/addresses`)).length, 18, '被拒後資料不變');

  // 通訊狀態彙總：已啟用位址最近一筆樣本的品質
  const second2 = addresses[3];
  await client.query('UPDATE scada_points SET enabled = true WHERE id = $1', [second2.id]);
  // 背景採集每秒也會替這些位址寫入通訊中斷樣本；被搶先時重寫再讀，彙總錯誤則重試後仍不符而失敗
  const sample = (point, quality) => client.query(
    'INSERT INTO scada_point_samples (point_id, sampled_at, value, quality) VALUES ($1, clock_timestamp(), $2, $3)',
    [point, quality === 'good' ? 1 : null, quality]);
  const aggregated = async (qualities, expected) => {
    let status;
    for (let attempt = 0; attempt < 10 && JSON.stringify(status) !== JSON.stringify(expected); attempt++) {
      for (const [point, quality] of qualities) await sample(point, quality);
      status = { module: (await modules(bus.id)).find(item => item.id === io.id).status,
        connection: (await connections()).find(item => item.id === bus.id).status };
    }
    assert.deepEqual(status, expected);
  };
  await aggregated([[used.id, 'good'], [second2.id, 'good']], { module: 'online', connection: 'online' });
  await aggregated([[used.id, 'good'], [second2.id, 'communicationLost']], { module: 'partial', connection: 'partial' });
  console.log('PASS: communication / in-use refusals and status aggregation');

  // 取消使用後可刪除；刪除模組一併刪除位址，刪除連線要先清空模組
  await client.query('UPDATE scada_points SET enabled = false WHERE device_id = $1', [io.id]);
  assert.equal((await call(administrator, 'DELETE', `/addresses/${used.id}`)).status, 204);
  assert.equal((await call(administrator, 'DELETE', `/modules/${io.id}`)).status, 204);
  const left = await client.query(`SELECT (SELECT count(*)::int FROM scada_points WHERE device_id = $1) AS points,
    (SELECT count(*)::int FROM scada_devices WHERE id = $1) AS devices`, [io.id]);
  assert.deepEqual(left.rows, [{ points: 0, devices: 0 }], '刪除模組一併刪除其位址');
  assert.equal((await call(administrator, 'DELETE', `/modules/${second.id}`)).status, 204);
  assert.equal((await call(administrator, 'DELETE', `/connections/${bus.id}`)).status, 204);
  assert.equal((await call(administrator, 'DELETE', `/connections/${bus.id}`)).status, 404);
  assert.equal((await connections()).some(item => item.id === bus.id), false);
  console.log('PASS: communication / deleting modules removes addresses and connections require no modules');

  // 稽核：成功與被拒
  const audit = await (await fetch(url + '/api/audit?limit=200', { headers: { Cookie: administrator } })).json();
  for (const [operation, outcome] of [['acquisition.connection.create', '201'], ['acquisition.connection.create', '400'],
    ['acquisition.connection.create', '409'], ['acquisition.connection.create', '403'],
    ['acquisition.module.create', '201'], ['acquisition.module.update', '200'], ['acquisition.module.delete', '409'],
    ['acquisition.address.create', '200'], ['acquisition.address.delete', '409']]) {
    assert.ok(audit.some(event => event.operation === operation && event.outcome === outcome), `${operation} ${outcome}`);
  }
  console.log('PASS: communication / audit records accepted and rejected changes');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'acquisition-connections',
  order: 260,
  run: async ({ url, administrator, client }) => {
    await verifyAcquisitionConnections(client, url, administrator);
  },
};
