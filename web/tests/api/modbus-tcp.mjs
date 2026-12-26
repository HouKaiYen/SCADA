import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { addConnection, addModule, closedPort, startSlave, waitFor, releaseEndpoint } from './modbus-slave.mjs';
import { verifyProtocolBindingImport } from './protocol-binding-import.mjs';

export async function verifyModbusTcp(client, url, administrator) {
  const gateway = createServer((socket) => {
    socket.on('error', () => socket.destroy());
    let input = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      input = Buffer.concat([input, chunk]);
      while (input.length >= 7 && input.length >= 6 + input.readUInt16BE(4)) {
        const length = 6 + input.readUInt16BE(4);
        const frame = input.subarray(0, length);
        input = input.subarray(length);
        const unit = frame[6];
        if (unit === 3) continue;
        assert.equal(frame[7], 3);
        const address = frame.readUInt16BE(8);
        assert.ok(address === 0 || (unit === 1 && [7, 8].includes(address)));
        assert.equal(frame.readUInt16BE(10), 1);
        const reply = Buffer.alloc(11);
        frame.copy(reply, 0, 0, 7);
        reply.writeUInt16BE(5, 4);
        reply[7] = 3;
        reply[8] = 2;
        reply.writeUInt16BE(unit * 100 + address, 9);
        socket.write(reply);
      }
    });
  });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  try {
    await releaseEndpoint(client, gateway.address().port);
    const { rows: [link] } = await client.query(`
      INSERT INTO scada_modbus_connections (id, transport, host, port, timeout_ms, retries)
      VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', $1, 300, 0) RETURNING id
    `, [gateway.address().port]);
    const points = [];
    for (const unit of [1, 2, 3]) {
      const { rows: [point] } = await client.query(`
        WITH device AS (
          INSERT INTO scada_devices (category_code, name, protocol)
          VALUES ('power', 'Loopback Modbus meter', 'modbus') RETURNING id
        ), settings AS (
          INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id)
          SELECT id, $1, 'tcp', $2 FROM device
        ), point AS (
          INSERT INTO scada_points (device_id, name, enabled)
          SELECT id, 'Register 0', true FROM device RETURNING id
        )
        INSERT INTO scada_modbus_points (point_id, area, address)
        SELECT id, 'holdingRegister', 0 FROM point RETURNING point_id
      `, [link.id, unit]);
      points.push(point.point_id);
    }
    const headers = { Cookie: administrator };
    const expected = [[100, 'good'], [200, 'good'], [null, 'communicationLost']];
    for (let attempt = 0; attempt < 70; attempt++) {
      const samples = await Promise.all(points.map(async (point) => {
        const response = await fetch(url + '/api/points/' + point + '/latest', { headers });
        if (!response.ok) return null;
        const sample = await response.json();
        return [sample.value, sample.quality];
      }));
      if (JSON.stringify(samples) === JSON.stringify(expected)) {
        const urlForPoint = url + '/api/points/' + points[0];
        const binding = urlForPoint + '/binding/modbus';
        const before = await (await fetch(binding, { headers })).json();
        assert.deepEqual(before.address, { area: 'holdingRegister', address: 0 });
        const put = (expectedAddress, address) => fetch(binding, {
          method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ expectedAddress, address: { area: 'holdingRegister', address } }),
        });
        assert.equal((await put(before.address, 65536)).status, 400);
        const updates = await Promise.all([put(before.address, 7), put(before.address, 7)]);
        assert.deepEqual(updates.map(response => response.status).sort(), [200, 409]);
        let applied = false;
        for (let retry = 0; retry < 120; retry++) {
          const latest = await (await fetch(urlForPoint + '/latest', { headers })).json();
          if (latest.value === 107) {
            applied = true;
            break;
          }
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        assert.ok(applied);
        const retained = await (await fetch(urlForPoint + '/history', { headers })).json();
        assert.ok(retained.some(sample => sample.value === 100));
        // 沒有設定記錄的數值點位，新值只供目前值使用，不列入歷史
        assert.ok(!retained.some(sample => sample.value === 107));
        assert.equal((await (await fetch(urlForPoint + '/latest', { headers })).json()).value, 107);
        const changes = await (await fetch(urlForPoint + '/binding/changes', { headers })).json();
        assert.equal(changes.length, 1);
        assert.equal(changes[0].previousAddress, 'holdingRegister:0');
        assert.equal(changes[0].address, 'holdingRegister:7');
        await verifyProtocolBindingImport(url, headers, points[0], 'modbus', 'holdingRegister:7', 'holdingRegister:8');
        console.log('PASS: point-management / TCP Gateway routes Unit IDs and records a timed-out unit');
        await verifyModuleReadings(client, url, administrator);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.fail('Modbus TCP values and timeout quality did not match');
  } finally {
    await new Promise((resolve) => gateway.close(resolve));
  }
}

/** 位址原始值快照：未啟用位址可診斷讀取、例外碼只標記該位址、不寫樣本與不改額度；③ 的區段用法。 */
async function verifyModuleReadings(client, url, administrator) {
  const headers = { Cookie: administrator };
  const get = (path, cookie = administrator) => fetch(url + path, { headers: cookie ? { Cookie: cookie } : {} });
  const readings = async (moduleId, query = '') => {
    const response = await get(`/api/acquisition/modules/${moduleId}/readings${query}`);
    assert.equal(response.status, 200, `${query} ${await response.clone().text()}`);
    return response.json();
  };
  const byRef = (items) => Object.fromEntries(items.map(item => [item.ref, item]));
  const operatorSignIn = async () => {
    const credentials = { username: 'readings-operator', password: 'ReadingsOperator2026!', role: 'operator' };
    const created = await fetch(url + '/api/accounts', {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(credentials),
    });
    assert.equal(created.status, 201);
    const login = await fetch(url + '/api/sessions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: credentials.username, password: credentials.password }),
    });
    assert.equal(login.status, 204);
    return login.headers.get('set-cookie').split(';')[0];
  };

  // 位址 0 已啟用；10–12、20、21、23 尚未被點位使用。11 回應例外碼 02
  const slave = await startSlave((unit, address) => {
    if (address === 11) return { exception: 2 };
    return { 0: 100, 10: 0xab, 12: 0xcd, 20: 0x4369, 21: 0x8000, 23: 1 }[address] ?? unit * 100 + address;
  });
  const silent = await startSlave(() => 'silent');
  try {
    const link = await addConnection(client, slave.port);
    const module = await addModule(client, link, 1, '快照測試模組', [0]);
    const unused = [10, 11, 12, 20, 21, 23];
    for (const address of unused) {
      await client.query(`
        WITH point AS (
          INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id
        )
        INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, 'holdingRegister', $3 FROM point`,
      [module.id, `快照未啟用 ${address}`, address]);
    }
    await waitFor(async () => {
      const latest = await get(`/api/points/${module.points[0]}/latest`);
      return latest.ok && (await latest.json()).value === 100;
    }, '已啟用位址已被採集');

    const quota = async () => (await client.query('SELECT count(*)::int AS enabled FROM scada_points WHERE enabled')).rows[0].enabled;
    const samples = async () => (await client.query(
      'SELECT count(*)::int AS total FROM scada_point_samples s JOIN scada_points p ON p.id = s.point_id WHERE p.device_id = $1',
      [module.id])).rows[0].total;
    const quotaBefore = await quota();
    const samplesBefore = await samples();
    const addressesBefore = await (await get(`/api/acquisition/modules/${module.id}/addresses`)).json();

    // ② 全模組：未啟用位址可讀、例外碼只讓該位址為 fault、已啟用位址取採集結果
    const all = await readings(module.id);
    assert.deepEqual(all.map(item => item.ref), ['40001', '40011', '40012', '40013', '40021', '40022', '40024']);
    const found = byRef(all);
    assert.equal(found['40011'].value, 0xab);
    assert.equal(found['40013'].value, 0xcd);
    assert.equal(found['40021'].value, 0x4369);
    assert.equal(found['40022'].value, 0x8000);
    assert.equal(found['40024'].value, 1);
    assert.deepEqual(found['40012'].fault, { kind: 'exception', code: 2 });
    assert.equal(found['40012'].value, undefined);
    assert.ok(Date.parse(found['40012'].readAt) > 0, '例外也有讀取時間');
    assert.equal(found['40001'].value, 100, '已啟用位址取採集結果');
    assert.equal(found['40001'].addressId, module.points[0]);
    assert.ok(all.filter(item => item.ref !== '40012').every(item => item.fault === undefined && Date.parse(item.readAt) > 0));
    assert.ok(slave.requests.some(request => request.address === 10 && request.count === 3), '相鄰位址批次讀取');
    assert.ok(slave.requests.some(request => request.address === 11 && request.count === 1), '整批例外時逐一讀取');

    // 讀取不改變額度、樣本與位址啟用狀態
    assert.equal(await quota(), quotaBefore, '點位額度不變');
    assert.equal(await samples(), samplesBefore, '樣本數不變');
    assert.deepEqual(await (await get(`/api/acquisition/modules/${module.id}/addresses`)).json(), addressesBefore);

    // ③ 區段：count=4 讀回 0x4369／0x8000，未建立位址為 notCreated
    const segment = await readings(module.id, '?area=holdingRegister&offset=20&count=4');
    assert.deepEqual(segment.map(item => [item.ref, item.value, item.fault?.kind]), [
      ['40021', 0x4369, undefined], ['40022', 0x8000, undefined], ['40023', undefined, 'notCreated'], ['40024', 1, undefined],
    ]);
    assert.equal(segment[2].addressId, undefined);
    assert.equal(segment[2].readAt, undefined);
    assert.equal(await quota(), quotaBefore);

    // 參數驗證、權限
    for (const query of ['?area=holdingRegister&offset=20&count=5', '?area=holdingRegister&offset=20&count=0',
      '?area=holdingRegister&offset=65535&count=2', '?area=holdingRegister&offset=-1&count=1', '?area=unknown&offset=0&count=1',
      '?area=holdingRegister', '?offset=1&count=1', '?count=1']) {
      assert.equal((await get(`/api/acquisition/modules/${module.id}/readings${query}`)).status, 400, query);
    }
    assert.equal((await get(`/api/acquisition/modules/${crypto.randomUUID()}/readings`)).status, 404);
    assert.equal((await get(`/api/acquisition/modules/${module.id}/readings`, '')).status, 401);
    const operator = await operatorSignIn();
    assert.equal((await get(`/api/acquisition/modules/${module.id}/readings`, operator)).status, 403);

    // 模組停用：全部位址為 disabled，不讀取設備
    const disable = (enabled) => fetch(`${url}/api/communication-status/modules/${module.id}`, {
      method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }),
    });
    assert.equal((await disable(false)).status, 200);
    await waitFor(async () => (await (await get(`/api/points/${module.points[0]}/latest`)).json()).quality === 'disabled', '模組已停用');
    const requestsAtDisable = slave.requests.length;
    const disabled = await readings(module.id);
    assert.ok(disabled.every(item => item.fault?.kind === 'disabled' && item.value === undefined));
    assert.equal(slave.requests.length, requestsAtDisable, '停用的模組不讀取');
    assert.equal((await disable(true)).status, 200);

    // 離線與逾時：整段位址都帶同一個原因
    const offlineLink = await addConnection(client, await closedPort());
    const offline = await addModule(client, offlineLink, 1, '快照離線模組', [0, 1], false);
    assert.deepEqual((await readings(offline.id)).map(item => item.fault), [{ kind: 'offline' }, { kind: 'offline' }]);
    const silentLink = await addConnection(client, silent.port, 200);
    const quiet = await addModule(client, silentLink, 1, '快照逾時模組', [0, 1], false);
    assert.deepEqual((await readings(quiet.id)).map(item => item.fault), [{ kind: 'timeout' }, { kind: 'timeout' }]);
    assert.deepEqual((await readings(quiet.id, '?area=holdingRegister&offset=0&count=3')).map(item => item.fault.kind),
      ['timeout', 'timeout', 'notCreated']);
    console.log('PASS: module-readings / unused addresses are readable, exception codes fault one address and nothing is persisted');
  } finally {
    await slave.close();
    await silent.close();
  }
}

/** 採集只讀啟用位址、使用模組的 Unit ID（改站號下一輪生效），並依連線的逾時與重試判斷成功或中斷。 */
async function verifyAcquisitionTargets(client, url, administrator) {
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const put = async (path, body) => {
    const response = await fetch(url + path, { method: 'PUT', headers, body: JSON.stringify(body) });
    assert.equal(response.status, 200, `${path} ${await response.clone().text()}`);
  };
  const latest = async (point) => {
    const response = await fetch(`${url}/api/points/${point}/latest`, { headers });
    return response.ok ? response.json() : {};
  };
  const reads = (point, value, quality = 'good') => waitFor(async () => {
    const sample = await latest(point);
    return sample.quality === quality && (value === undefined || sample.value === value);
  }, `點位讀值 ${value} ${quality}`, 300);
  const created = [];
  const slaves = [];
  const slaveFor = async (behavior) => {
    const slave = await startSlave(behavior);
    slaves.push(slave);
    return slave;
  };
  const moduleFor = async (link, unit, name, addresses) => {
    const module = await addModule(client, link, unit, name, addresses);
    created.push(module.id);
    return module;
  };
  try {
    // 同一閘道下兩個 Unit ID；每個模組另有尚未被點位使用的位址
    const gateway = await slaveFor((unit, address) => unit * 100 + address);
    const link = await addConnection(client, gateway.port);
    const first = await moduleFor(link, 1, '採集模組甲', [0, 2]);
    const second = await moduleFor(link, 10, '採集模組乙', [5]);
    for (const module of [first, second]) {
      for (const address of [1, 30]) {
        await client.query(`
          WITH point AS (
            INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id
          )
          INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, 'holdingRegister', $3 FROM point`,
        [module.id, `採集未啟用 ${address}`, address]);
      }
    }
    await reads(first.points[0], 100);
    await reads(first.points[1], 102);
    await reads(second.points[0], 1005);
    const targets = () => [...new Set(gateway.requests.map(request => `${request.unit}:${request.address}:${request.count}`))].sort();
    assert.deepEqual(targets(), ['10:5:1', '1:0:1', '1:2:1'], '只讀取啟用位址，各用所屬模組的 Unit ID');

    await put(`/api/acquisition/modules/${first.id}`, { name: '採集模組甲', unitId: 7 });
    await reads(first.points[0], 700);
    await reads(first.points[1], 702);
    // 改站號後的下一輪起只用新站號：再等完整幾輪確認舊站號不再出現
    gateway.requests.length = 0;
    await waitFor(() => gateway.requests.filter(request => request.unit === 7).length >= 4, '新站號持續採集');
    assert.deepEqual(targets(), ['10:5:1', '7:0:1', '7:2:1']);
    console.log('PASS: acquisition / reads only enabled addresses with each module Unit ID, applying changes next round');

    // 重試：同一條連線的前兩次請求不回應，第三次才回應
    const flaky = await slaveFor((unit, address, code, attempt) => (attempt < 3 ? 'silent' : 55));
    const flakyLink = await addConnection(client, flaky.port);
    await put(`/api/acquisition/connections/${flakyLink}`,
      { transport: 'tcp', host: '127.0.0.1', port: flaky.port, timeoutMs: 300, retries: 2 });
    const retried = await moduleFor(flakyLink, 1, '採集重試模組', [0]);
    await reads(retried.points[0], 55);
    await put(`/api/acquisition/connections/${flakyLink}`,
      { transport: 'tcp', host: '127.0.0.1', port: flaky.port, timeoutMs: 300, retries: 1 });
    await reads(retried.points[0], undefined, 'communicationLost');
    console.log('PASS: acquisition / retries decide between a good sample and communicationLost');

    // 逾時：回應固定延後 1.5 秒，逾時 300 ms 讀不到，放寬到 10 秒後下一輪讀到
    const slow = await slaveFor(() => ({ delay: 1500, value: 77 }));
    const slowLink = await addConnection(client, slow.port);
    const late = await moduleFor(slowLink, 1, '採集慢回應模組', [0]);
    await reads(late.points[0], undefined, 'communicationLost');
    await put(`/api/acquisition/connections/${slowLink}`,
      { transport: 'tcp', host: '127.0.0.1', port: slow.port, timeoutMs: 10000, retries: 0 });
    await reads(late.points[0], 77);
    console.log('PASS: acquisition / the connection timeout decides whether a delayed reply is accepted');
  } finally {
    // 停止採集這些位址，後續情境不必再等已關閉的模擬從站
    await client.query('UPDATE scada_points SET enabled = false WHERE device_id = ANY($1)', [created]);
    for (const slave of slaves) await slave.close();
  }
}

/** 批次讀取：相鄰位址依區塊大小合併、某段失敗只影響該段、同一輪同一連線只開一條 TCP。 */
async function verifyBatchReading(client, url, administrator) {
  const range = (start, count) => Array.from({ length: count }, (_, index) => start + index);
  // unit 1：兩段各 30 個；unit 2：區塊 32、50 個；unit 3：第二段不回應；unit 4：中間有一個不存在的位址
  const slave = await startSlave((unit, address) => {
    if (unit === 3 && address >= 100) return 'silent';
    if (unit === 4 && address === 1) return { exception: 2 };
    return unit * 1000 + address;
  });
  let link;
  const modules = [];
  try {
    link = await addConnection(client, slave.port);
    modules.push(await addModule(client, link, 1, '批次兩段', [...range(0, 30), ...range(100, 30)]));
    modules.push(await addModule(client, link, 2, '批次區塊', range(0, 50)));
    modules.push(await addModule(client, link, 3, '批次無回應', [0, 100]));
    modules.push(await addModule(client, link, 4, '批次缺位址', [0, 1, 2]));
    await client.query('UPDATE scada_modbus_devices SET register_block = 32 WHERE device_id = $1', [modules[1].id]);

    const latest = async (point) => {
      const response = await fetch(`${url}/api/points/${point}/latest`, { headers: { Cookie: administrator } });
      if (!response.ok) return 'none';
      const sample = await response.json();
      return `${sample.value}/${sample.quality}`;
    };
    const reads = (point, value, quality = 'good') => waitFor(async () => await latest(point) === `${value}/${quality}`,
      `點位應為 ${value}/${quality}`, 300);
    // 讀值與逐點讀取相同：每個位址拿到自己的值
    await reads(modules[0].points[29], 1029);
    await reads(modules[0].points[59], 1129);
    await reads(modules[1].points[49], 2049);
    await reads(modules[2].points[0], 3000);
    await reads(modules[2].points[1], null, 'communicationLost');
    await reads(modules[3].points[0], 4000);
    await reads(modules[3].points[2], 4002);
    await reads(modules[3].points[1], null, 'communicationLost');

    // 上面建點位期間的輪次只含部分點位；清掉後看完整的輪次
    slave.requests.length = 0;
    await waitFor(() => slave.requests.filter(request => request.unit === 2).length >= 4, '持續批次採集');
    const shape = (unit) => [...new Set(slave.requests.filter(request => request.unit === unit)
      .map(request => `${request.address}:${request.count}`))].sort();
    assert.deepEqual(shape(1), ['0:30', '100:30']);
    assert.deepEqual(shape(2), ['0:32', '32:18']);
    // 同一輪的第一個模組與下一個模組走同一條 TCP 連線
    const first = slave.requests.find(request => request.unit === 1);
    assert.equal(slave.requests.find(request => request.unit === 2).connection, first.connection);
    console.log('PASS: acquisition / adjacent addresses are read in blocks over one connection per round');
  } finally {
    await client.query('UPDATE scada_points SET enabled = false WHERE device_id = ANY($1)',
      [modules.map(module => module.id)]);
    await slave.close();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'modbus-tcp',
  order: 280,
  run: async ({ url, administrator, client }) => {
    await verifyModbusTcp(client, url, administrator);
    await verifyAcquisitionTargets(client, url, administrator);
    await verifyBatchReading(client, url, administrator);
  },
};
