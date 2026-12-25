import assert from 'node:assert/strict';
import {
  addConnection,
  addModule,
  closedPort,
  startSlave,
  waitFor,
} from './modbus-slave.mjs';
import { startBacnetSlave } from './bacnet-slave.mjs';

// OpenSpec add-communication-status-page / 通訊狀態頁：停用與恢復、狀態讀取與異常原因。
export async function verifyCommunicationStatus(client, url, administrator) {
  const users = await verifySwitches(client, url, administrator);
  await verifyDisabledPolling(client, url, administrator);
  await verifyStatusReasons(client, url, administrator, users);
  await verifyBacnetStatus(client, url, administrator, users);
  return users;
}

async function verifySwitches(client, url, administrator) {
  const json = (cookie) => ({
    Cookie: cookie,
    'Content-Type': 'application/json',
  });
  const call = (cookie, method, path, body) =>
    fetch(url + path, {
      method,
      headers: cookie ? json(cookie) : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const signIn = async (username, password, role) => {
    assert.equal(
      (
        await call(administrator, 'POST', '/api/accounts', {
          username,
          password,
          role,
        })
      ).status,
      201,
    );
    const response = await call('', 'POST', '/api/sessions', {
      username,
      password,
    });
    assert.equal(
      response.status,
      204,
      username + ' ' + (await response.clone().text()),
    );
    return response.headers.get('set-cookie').split(';')[0];
  };
  const operator = await signIn(
    'status-operator',
    'StatusOperator2026!',
    'operator',
  );
  const viewer = await signIn('status-viewer', 'StatusViewer2026!', 'viewer');

  // 一條連線與兩個模組（位址不會有人接聽，內容只用來測啟用旗標）
  const {
    rows: [link],
  } = await client.query(`
    INSERT INTO scada_modbus_connections (id, transport, host, port, timeout_ms, retries)
    VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', 1, 100, 0) RETURNING id`);
  const modules = [];
  for (const unit of [1, 2]) {
    const {
      rows: [module],
    } = await client.query(
      `
      WITH device AS (
        INSERT INTO scada_devices (category_code, name, protocol)
        VALUES ('communication-module', $3, 'modbus') RETURNING id
      )
      INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id)
      SELECT id, $1, 'tcp', $2 FROM device RETURNING device_id AS id`,
      [link.id, unit, `狀態測試模組 ${unit}`],
    );
    modules.push(module.id);
  }
  const flags = async () =>
    (
      await client.query(
        `
    SELECT (SELECT enabled FROM scada_modbus_connections WHERE id = $1) AS connection,
      (SELECT enabled FROM scada_modbus_devices WHERE device_id = $2) AS module`,
        [link.id, modules[0]],
      )
    ).rows[0];

  assert.deepEqual(
    await flags(),
    { connection: true, module: true },
    '新建的連線與模組預設啟用',
  );

  // 停用模組：200，回傳更新後的模組，稽核為「模組停用」
  const disabled = await call(
    operator,
    'PATCH',
    `/api/communication-status/modules/${modules[0]}`,
    { enabled: false },
  );
  assert.equal(disabled.status, 200);
  assert.equal((await disabled.json()).enabled, false);
  assert.deepEqual(await flags(), { connection: true, module: false });
  const repeated = await call(
    operator,
    'PATCH',
    `/api/communication-status/modules/${modules[0]}`,
    { enabled: false },
  );
  assert.equal(repeated.status, 200, '重複停用冪等');
  assert.equal(
    (
      await call(
        administrator,
        'PATCH',
        `/api/communication-status/modules/${modules[0]}`,
        { enabled: true },
      )
    ).status,
    200,
  );
  assert.deepEqual(await flags(), { connection: true, module: true });

  // 停用連線
  const connection = await call(
    administrator,
    'PATCH',
    `/api/communication-status/connections/${link.id}`,
    { enabled: false },
  );
  assert.equal(connection.status, 200);
  assert.equal((await connection.json()).enabled, false);
  assert.deepEqual(await flags(), { connection: false, module: true });

  // 修改連線設定不會把停用狀態蓋回啟用
  const current = (
    await (
      await call(administrator, 'GET', '/api/acquisition/connections')
    ).json()
  ).find((item) => item.id === link.id);
  assert.equal(
    (
      await call(
        administrator,
        'PUT',
        `/api/acquisition/connections/${link.id}`,
        { ...current, timeoutMs: 200 },
      )
    ).status,
    200,
  );
  assert.deepEqual(
    await flags(),
    { connection: false, module: true },
    'PUT 設定不改啟用旗標',
  );
  assert.equal(
    (
      await call(
        administrator,
        'PATCH',
        `/api/communication-status/connections/${link.id}`,
        { enabled: true },
      )
    ).status,
    200,
  );

  // 權限與驗證
  assert.equal(
    (
      await call(
        viewer,
        'PATCH',
        `/api/communication-status/connections/${link.id}`,
        { enabled: false },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await call(
        viewer,
        'PATCH',
        `/api/communication-status/modules/${modules[0]}`,
        { enabled: false },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await call(
        '',
        'PATCH',
        `/api/communication-status/modules/${modules[0]}`,
        { enabled: false },
      )
    ).status,
    401,
  );
  assert.deepEqual(
    await flags(),
    { connection: true, module: true },
    '被拒絕時資料不變',
  );
  const random = '00000000-0000-4000-8000-000000000001';
  assert.equal(
    (
      await call(
        administrator,
        'PATCH',
        `/api/communication-status/modules/${random}`,
        { enabled: false },
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await call(
        administrator,
        'PATCH',
        `/api/communication-status/connections/${random}`,
        { enabled: false },
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await call(
        administrator,
        'PATCH',
        `/api/communication-status/modules/${modules[0]}`,
        {},
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await call(
        administrator,
        'PATCH',
        `/api/communication-status/modules/${modules[0]}`,
        { enabled: 'no' },
      )
    ).status,
    400,
  );
  console.log(
    'PASS: communication-status / connections and modules can be disabled and restored by control users',
  );

  const audit = await (
    await call(administrator, 'GET', '/api/audit?limit=200')
  ).json();
  for (const [operation, outcome] of [
    ['acquisition.module.disable', '200'],
    ['acquisition.module.enable', '200'],
    ['acquisition.connection.disable', '200'],
    ['acquisition.connection.enable', '200'],
    ['acquisition.connection.availability', '403'],
    ['acquisition.module.disable', '404'],
  ]) {
    assert.ok(
      audit.some(
        (event) => event.operation === operation && event.outcome === outcome,
      ),
      `${operation} ${outcome}`,
    );
  }
  console.log(
    'PASS: communication-status / switching is recorded in the audit log',
  );
  return { operator, viewer, link: link.id, modules };
}

async function verifyDisabledPolling(client, url, administrator) {
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const patch = (kind, id, enabled) =>
    fetch(`${url}/api/communication-status/${kind}/${id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ enabled }),
    });
  const latest = async (point) => {
    const response = await fetch(`${url}/api/points/${point}/latest`, {
      headers,
    });
    return response.ok ? response.json() : null;
  };
  const quality = async (points) =>
    (await Promise.all(points.map(latest))).map(
      (sample) => sample?.quality ?? null,
    );
  const slave = await startSlave((unit, address) => unit * 100 + address);
  try {
    const link = await addConnection(client, slave.port);
    const meter = await addModule(client, link, 1, '停用測試電表', [0, 1]);
    const io = await addModule(client, link, 2, '停用測試 IO', [0]);
    const all = [...meter.points, ...io.points];
    await waitFor(
      async () => (await quality(all)).every((item) => item === 'good'),
      '三個點位通訊正常',
    );

    // 由停用模組的位址換算的設備點位，也要是已停用而不是讀不到
    const {
      rows: [{ device_id: deviceId }],
    } = await client.query('SELECT device_id FROM scada_points WHERE id = $1', [
      meter.points[0],
    ]);
    const derived = crypto.randomUUID();
    const created = await fetch(url + '/api/points/' + derived + '/decoding', {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        revision: 0,
        deviceId,
        name: '停用測試換算點位',
        rule: { mode: 'registerBit', sources: [meter.points[0]], bit: 2 },
      }),
    });
    assert.equal(created.status, 200, await created.clone().text());
    await waitFor(
      async () => (await quality([derived]))[0] === 'good',
      '換算點位通訊正常',
    );

    // 停用模組：只停止該站號，點位品質為已停用，值為空
    assert.equal((await patch('modules', meter.id, false)).status, 200);
    await waitFor(
      async () =>
        (await quality(meter.points)).every((item) => item === 'disabled'),
      '電表點位已停用',
    );
    assert.equal((await latest(meter.points[0])).value, null);
    await waitFor(
      async () => (await quality([derived]))[0] === 'disabled',
      '換算點位已停用',
    );
    assert.equal((await latest(derived)).value, null);
    assert.deepEqual(await quality(io.points), ['good'], '其他模組不受影響');
    const frozen = slave.requests.filter(
      (request) => request.unit === 1,
    ).length;
    await new Promise((resolve) => setTimeout(resolve, 2500));
    assert.equal(
      slave.requests.filter((request) => request.unit === 1).length,
      frozen,
      '停用的模組不再被讀取',
    );
    assert.ok(
      slave.requests.filter((request) => request.unit === 2).length > 0,
    );

    // 恢復模組
    assert.equal((await patch('modules', meter.id, true)).status, 200);
    await waitFor(
      async () =>
        (await quality(meter.points)).every((item) => item === 'good'),
      '電表點位恢復讀取',
    );
    assert.equal((await latest(meter.points[1])).value, 101);
    await waitFor(
      async () => (await quality([derived]))[0] === 'good',
      '換算點位恢復讀取',
    );

    // 停用連線：其下全部模組停止讀取
    assert.equal((await patch('connections', link, false)).status, 200);
    await waitFor(
      async () => (await quality(all)).every((item) => item === 'disabled'),
      '連線下全部點位已停用',
    );
    const stopped = slave.requests.length;
    await new Promise((resolve) => setTimeout(resolve, 2500));
    assert.equal(slave.requests.length, stopped, '停用的連線不再被讀取');
    assert.equal((await patch('connections', link, true)).status, 200);
    await waitFor(
      async () => (await quality(all)).every((item) => item === 'good'),
      '連線恢復後重新讀取',
    );
    console.log(
      'PASS: communication-status / disabled modules and connections stop polling and report disabled quality',
    );
  } finally {
    await slave.close();
  }
}

async function verifyStatusReasons(
  client,
  url,
  administrator,
  { operator, viewer },
) {
  const headers = { Cookie: administrator };
  const status = async (cookie = administrator) => {
    const response = await fetch(url + '/api/communication-status', {
      headers: { Cookie: cookie },
    });
    assert.equal(response.status, 200);
    return (await response.json()).connections;
  };
  const moduleOf = async (id) =>
    (await status())
      .flatMap((item) => item.modules)
      .find((item) => item.id === id);
  const connectionOf = async (id) =>
    (await status()).find((item) => item.id === id);

  assert.equal((await fetch(url + '/api/communication-status')).status, 401);
  assert.equal(
    (
      await fetch(url + '/api/acquisition/connections', {
        headers: { Cookie: operator },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await fetch(url + '/api/communication-status', {
        headers: { Cookie: viewer },
      })
    ).status,
    200,
  );
  assert.ok(Array.isArray(await status(operator)), '操作員可讀取通訊狀態');

  // 設備狀態會變動：位址 0 回應正常、位址 1 回應例外碼 02、位址 2 永不回應
  let mode = 'normal';
  const slave = await startSlave((unit, address) => {
    if (mode === 'silent') return 'silent';
    if (unit === 2) return { exception: 2 };
    if (unit === 3 && address === 1) return { exception: 2 };
    return unit * 100 + address;
  });
  const refusedLink = await addConnection(client, await closedPort());
  const refused = await addModule(client, refusedLink, 1, '連線失敗模組', [0]);
  const liveLink = await addConnection(client, slave.port, 300);
  const good = await addModule(client, liveLink, 1, '正常模組', [0, 1]);
  const exception = await addModule(client, liveLink, 2, '例外模組', [10008]);
  const partial = await addModule(
    client,
    liveLink,
    3,
    '部分異常模組',
    [0, 1, 2, 3],
  );
  const idle = await addModule(client, liveLink, 4, '沒有點位的模組', []);
  try {
    // 連線失敗
    const failed = await waitFor(async () => {
      const item = await moduleOf(refused.id);
      return item?.state === 'abnormal' ? item : null;
    }, '連線失敗的模組異常');
    assert.deepEqual(failed.reason, { kind: 'connectionFailed' });
    assert.ok(
      failed.since && !Number.isNaN(Date.parse(failed.since)),
      '有異常開始時間',
    );
    assert.equal(failed.lastSuccessAt, null, '從未成功');
    const failedLink = await connectionOf(refusedLink);
    assert.equal(failedLink.state, 'abnormal');
    assert.deepEqual(failedLink.reason, { kind: 'connectionFailed' });
    assert.equal(failedLink.abnormalModules, 1);
    assert.equal(failedLink.transport, 'tcp');
    assert.equal(failedLink.host, '127.0.0.1');

    // 例外碼、部分點位異常、正常、沒有資料
    await waitFor(
      async () => (await moduleOf(partial.id))?.state === 'abnormal',
      '部分異常模組',
    );
    assert.deepEqual((await moduleOf(exception.id)).reason, {
      kind: 'modbusException',
      exceptionCode: 2,
    });
    assert.deepEqual((await moduleOf(partial.id)).reason, {
      kind: 'partialFailure',
      failedCount: 1,
      totalCount: 4,
    });
    const healthy = await moduleOf(good.id);
    assert.equal(healthy.state, 'normal');
    assert.equal(healthy.reason, null);
    assert.equal(healthy.since, null);
    assert.ok(Date.parse(healthy.lastSuccessAt) > 0, '正常模組有最近成功時間');
    assert.equal(
      (await moduleOf(idle.id)).state,
      'unknown',
      '沒有啟用點位為狀態未知',
    );
    const live = await connectionOf(liveLink);
    assert.equal(live.state, 'abnormal');
    assert.equal(live.abnormalModules, 2);
    assert.equal(live.reason, null, '異常模組原因不同時連線不顯示單一原因');
    assert.deepEqual(
      live.modules.map((item) => item.unitId),
      [1, 2, 3, 4],
      '模組依站號排序',
    );

    // 連線逾時：設備接受連線卻不回應
    mode = 'silent';
    const slow = await waitFor(async () => {
      const item = await moduleOf(good.id);
      return item?.state === 'abnormal' ? item : null;
    }, '正常模組變為逾時');
    assert.deepEqual(slow.reason, { kind: 'timeout' });
    assert.ok(slow.lastSuccessAt, '保留最近成功時間');
    assert.ok(Date.parse(slow.since) >= Date.parse(slow.lastSuccessAt));

    // 停用：狀態顯示已停用，不再有原因
    mode = 'normal';
    assert.equal(
      (
        await fetch(`${url}/api/communication-status/modules/${good.id}`, {
          method: 'PATCH',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: false }),
        })
      ).status,
      200,
    );
    const stopped = await moduleOf(good.id);
    assert.equal(stopped.state, 'disabled');
    assert.equal(stopped.enabled, false);
    assert.equal(stopped.reason, null);
    assert.equal(
      (
        await fetch(`${url}/api/communication-status/connections/${liveLink}`, {
          method: 'PATCH',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: false }),
        })
      ).status,
      200,
    );
    const off = await connectionOf(liveLink);
    assert.equal(off.state, 'disabled');
    assert.ok(
      off.modules.every((item) => item.state === 'disabled'),
      '連線停用時其下模組一併顯示已停用',
    );
    console.log(
      'PASS: communication-status / reports connection failure, timeout, device exception and partial failures',
    );
  } finally {
    await slave.close();
  }
}

/** 直接建立 BACnet 設備與原始點位；採集讀原始點位。 */
async function addBacnetDevice(client, port, name, objects) {
  const {
    rows: [{ id }],
  } = await client.query(
    `
    WITH device AS (
      INSERT INTO scada_devices (category_code, name, protocol)
      VALUES ('communication-module', $1, 'bacnetIp') RETURNING id
    )
    INSERT INTO scada_bacnet_devices (device_id, address, port)
    SELECT id, '127.0.0.1', $2 FROM device RETURNING device_id AS id`,
    [name, port],
  );
  const points = [];
  for (const instance of objects) {
    const {
      rows: [point],
    } = await client.query(
      `
      WITH point AS (
        INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, true) RETURNING id
      )
      INSERT INTO scada_bacnet_points (point_id, object_type, object_instance, property_id)
      SELECT id, 2, $3, 85 FROM point RETURNING point_id AS id`,
      [id, `AV-${instance}`, instance],
    );
    points.push(point.id);
  }
  return { id, name, points };
}

// OpenSpec add-bacnet-objects / BACnet 設備通訊狀態。
async function verifyBacnetStatus(
  client,
  url,
  administrator,
  { operator, viewer },
) {
  const call = (cookie, method, path, body) =>
    fetch(url + path, {
      method,
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const slave = await startBacnetSlave({ '2:1': 5, '2:2': 6 });
  const added = [];
  const patch = (cookie, id, body) =>
    call(
      cookie,
      'PATCH',
      `/api/communication-status/bacnet-devices/${id}`,
      body,
    );
  try {
    const live = await addBacnetDevice(
      client,
      slave.port,
      'BACnet 正常設備',
      [1, 2],
    );
    const silent = await addBacnetDevice(
      client,
      await closedPort(),
      'BACnet 逾時設備',
      [1],
    );
    added.push(live, silent);
    const deviceOf = async (id) => {
      const response = await call(viewer, 'GET', '/api/communication-status');
      assert.equal(response.status, 200);
      return (await response.json()).bacnetDevices.find(
        (item) => item.id === id,
      );
    };
    const until = (id, predicate, message) =>
      waitFor(async () => {
        const item = await deviceOf(id);
        return item && predicate(item) ? item : null;
      }, message);

    const healthy = await until(
      live.id,
      (item) => item.state === 'normal',
      'BACnet 設備正常',
    );
    assert.deepEqual(
      [
        healthy.name,
        healthy.host,
        healthy.port,
        healthy.enabled,
        healthy.reason,
        healthy.since,
      ],
      [live.name, '127.0.0.1', slave.port, true, null, null],
    );
    assert.ok(Date.parse(healthy.lastSuccessAt) > 0);
    const failed = await until(
      silent.id,
      (item) => item.state === 'abnormal',
      'BACnet 設備異常',
    );
    assert.ok(
      ['timeout', 'connectionFailed'].includes(failed.reason.kind),
      failed.reason.kind,
    );
    assert.ok(Date.parse(failed.since) > 0);
    assert.equal(failed.lastSuccessAt, null);
    console.log(
      'PASS: communication-status / BACnet devices report state, reason and times',
    );

    slave.fail('2:2', 'error');
    await until(
      live.id,
      (item) =>
        item.reason?.kind === 'partialFailure' &&
        item.reason.failedCount === 1 &&
        item.reason.totalCount === 2,
      '部分點位異常',
    );
    slave.fail('2:1', 'error');
    await until(
      live.id,
      (item) => item.reason?.kind === 'deviceError',
      '設備回應錯誤',
    );
    slave.fail('2:1', 'silent');
    slave.fail('2:2', 'silent');
    const slow = await until(
      live.id,
      (item) => item.reason?.kind === 'timeout',
      '沒有回應為逾時',
    );
    assert.ok(slow.lastSuccessAt, '保留最近成功時間');
    slave.fail('2:1', null);
    slave.fail('2:2', null);
    await until(
      live.id,
      (item) => item.state === 'normal' && item.reason === null,
      '恢復正常',
    );
    console.log(
      'PASS: communication-status / BACnet errors, timeouts and partial failures are told apart',
    );

    assert.equal((await patch('', live.id, { enabled: false })).status, 401);
    assert.equal(
      (await patch(viewer, live.id, { enabled: false })).status,
      403,
    );
    assert.equal(
      (await patch(operator, crypto.randomUUID(), { enabled: false })).status,
      404,
    );
    assert.equal((await patch(operator, live.id, {})).status, 400);
    const disabled = await patch(operator, live.id, { enabled: false });
    assert.equal(disabled.status, 200);
    assert.deepEqual(
      [(await disabled.json()).state, (await deviceOf(live.id)).enabled],
      ['disabled', false],
    );
    const latest = async (point) =>
      await (
        await call(administrator, 'GET', `/api/points/${point}/latest`)
      ).json();
    await waitFor(
      async () => (await latest(live.points[0])).quality === 'disabled',
      'BACnet 點位已停用',
    );
    assert.equal((await latest(live.points[0])).value, null);
    const stopped = slave.requests.length;
    await new Promise((resolve) => setTimeout(resolve, 2500));
    assert.equal(slave.requests.length, stopped, '停用的設備不再被讀取');

    // 工程人員修改設備設定不會順便恢復
    assert.equal(
      (
        await call(
          administrator,
          'PUT',
          `/api/acquisition/bacnet-devices/${live.id}`,
          { name: live.name, host: '127.0.0.1', port: slave.port },
        )
      ).status,
      200,
    );
    assert.equal((await deviceOf(live.id)).enabled, false);
    assert.equal(
      (await patch(operator, live.id, { enabled: true })).status,
      200,
    );
    await waitFor(
      async () => (await latest(live.points[0])).quality === 'good',
      'BACnet 點位恢復讀取',
    );

    const audit = await (
      await call(administrator, 'GET', '/api/audit?limit=200')
    ).json();
    for (const [operation, outcome] of [
      ['disable', '200'],
      ['enable', '200'],
    ]) {
      assert.ok(
        audit.some(
          (event) =>
            event.operation === `acquisition.bacnetDevice.${operation}` &&
            event.outcome === outcome &&
            event.targetName?.includes(live.name),
        ),
        operation,
      );
    }
    console.log(
      'PASS: communication-status / control users disable and restore BACnet devices with audit',
    );
  } finally {
    for (const device of added)
      await patch(administrator, device.id, { enabled: false });
    slave.close();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'communication-status',
  seconds: 30,
  order: 290,
  run: async ({ url, administrator, client }) => {
    await verifyCommunicationStatus(client, url, administrator);
  },
};
