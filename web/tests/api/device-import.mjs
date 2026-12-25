import assert from 'node:assert/strict';
import { releaseEndpoint, startSlave, waitFor } from './modbus-slave.mjs';

// OpenSpec add-device-template-import / 匯入設備：整批建立、一次回報全部問題、失敗不留部分資料。
export async function verifyDeviceImport(client, url, administrator) {
  const send = (method, path, body, cookie = administrator) => fetch(url + path, {
    method,
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const read = async (path) => {
    const response = await send('GET', path);
    assert.equal(response.status, 200, path);
    return response.json();
  };
  const counts = async () => (await client.query(`SELECT
    (SELECT count(*) FROM scada_modbus_connections)::int AS connections,
    (SELECT count(*) FROM scada_modbus_devices)::int AS modules,
    (SELECT count(*) FROM scada_points)::int AS points,
    (SELECT count(*) FROM scada_equipment)::int AS equipment,
    (SELECT count(*) FROM scada_meters)::int AS meters`)).rows[0];
  const preview = async (body) => {
    const response = await send('POST', '/api/acquisition/device-imports', body);
    assert.equal(response.status, 201, await response.clone().text());
    return response.json();
  };
  const apply = (id, cookie) =>
    send('PATCH', `/api/acquisition/device-imports/${id}`, { status: 'applied' }, cookie);

  const credentials = { username: 'import-operator', password: 'ImportOperator2026!', role: 'operator' };
  assert.equal((await send('POST', '/api/accounts', credentials)).status, 201);
  const login = await fetch(url + '/api/sessions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: credentials.username, password: credentials.password }),
  });
  assert.equal(login.status, 204);
  const operator = login.headers.get('set-cookie').split(';')[0];

  // 能源管理子系統啟用後才能建立電表
  const site = await read('/api/site/configuration');
  if (!site.subsystems.some((item) => item.id === 'energy' && item.enabled)) {
    const saved = await send('PUT', '/api/site/configuration', {
      revision: site.revision,
      pages: site.pages,
      subsystems: [...site.subsystems.filter((item) => item.id !== 'energy'
        && (item.enabled || item.pageIds.length > 0)), { id: 'energy', enabled: true, pageIds: [] }],
    });
    assert.equal(saved.status, 200, await saved.clone().text());
  }

  // 位址的值就是位移，方便核對每個迴路讀到自己的位址
  const slave = await startSlave((unit, address) => address);
  const created = [];
  try {
    await releaseEndpoint(client, slave.port);
    // 與畫面送出的點位欄位相同
    const settings = (name, format, unit) => ({
      id: crypto.randomUUID(), addressId: crypto.randomUUID(), name, unit, writable: false, pulse: false,
      icon: null, offText: '', onText: '', feedbackPointId: null, codeRadix: null, history: null, states: [],
      alarm: null, alarmTarget: null,
      decode: {
        mode: 'registers', format, lowWordFirst: false, swapBytes: false, decimalPlaces: 0, multiplier: 1,
        decimalPlacesSourceId: null, multiplierSourceId: null, multiplierIsPower: false, invalidRaw: null,
      },
    });
    const meter = (loop, extra = {}) => ({
      name: `B1 匯入電表-${loop}`, subsystemId: 'energy', pageId: null, meter: { kind: 'electric' },
      points: [
        { area: 'holdingRegister', offset: (loop - 1) * 100, meterItem: 'power', settings: settings('功率', 'uint16', 'kW') },
        { area: 'holdingRegister', offset: (loop - 1) * 100 + 1, meterItem: 'energy', settings: settings('電量', 'uint32', 'kWh') },
      ],
      ...extra,
    });
    const body = {
      connection: { host: '127.0.0.1', port: slave.port },
      module: { unitId: 1, name: '三迴路電表 #1' },
      registerBlock: 32,
      coilBlock: null,
      equipment: [meter(1), meter(2), meter(3)],
    };
    const before = await counts();

    assert.equal((await send('POST', '/api/acquisition/device-imports', body, operator)).status, 403);
    const planned = await preview(body);
    assert.equal(planned.status, 'preview');
    assert.deepEqual(planned.problems, []);
    assert.deepEqual(planned.summary, { connections: 1, modules: 1, equipment: 3, points: 6 });
    assert.equal((await apply(planned.id, operator)).status, 403);
    assert.deepEqual(await counts(), before, '預覽與被拒的請求不寫入資料');

    const applied = await apply(planned.id);
    assert.equal(applied.status, 200, await applied.clone().text());
    assert.deepEqual((await applied.json()).summary, planned.summary);
    assert.equal((await apply(planned.id)).status, 409, '同一筆匯入不可套用兩次');
    const after = await counts();
    assert.equal(after.connections - before.connections, 1);
    assert.equal(after.modules - before.modules, 1);
    assert.equal(after.equipment - before.equipment, 3);
    assert.equal(after.meters - before.meters, 3);

    const { rows: [module] } = await client.query(`
      SELECT d.device_id AS id, d.connection_id, d.register_block, d.coil_block FROM scada_modbus_devices d
      JOIN scada_modbus_connections c ON c.id = d.connection_id WHERE c.host = '127.0.0.1' AND c.port = $1`, [slave.port]);
    assert.deepEqual([module.register_block, module.coil_block], [32, null]);
    const meters = (await read('/api/meters')).filter((item) => item.moduleId === module.id);
    assert.deepEqual(meters.map((item) => item.name).sort(), ['B1 匯入電表-1', 'B1 匯入電表-2', 'B1 匯入電表-3']);
    created.push(...meters.map((item) => item.equipmentId));
    // 第 2 迴路讀到 100 與 101–102（32 位元）
    const second = meters.find((item) => item.name === 'B1 匯入電表-2');
    for (const [item, expected] of [['power', 100], ['energy', 101 * 65536 + 102]]) {
      const { pointId } = second.points.find((point) => point.item === item);
      await waitFor(async () => {
        const response = await send('GET', `/api/points/${pointId}/latest`);
        return response.ok && (await response.json()).value === expected;
      }, `匯入的${item}讀值應為 ${expected}`, 200);
    }
    console.log('PASS: device-import / one request creates the connection, module, addresses, meters and points');

    // 既有模組上位址已被使用：每個迴路都列出，整批不匯入
    const existing = {
      ...body, connection: { id: module.connection_id }, module: { id: module.id },
      equipment: [meter(1, { name: '重複-1' }), meter(2, { name: '重複-2' })],
    };
    const taken = await counts();
    const conflicted = await preview(existing);
    for (const [name, ref] of [['重複-1', '40001'], ['重複-2', '40101']]) {
      assert.ok(conflicted.problems.some((problem) => problem.message.includes(name) && problem.message.includes(ref)),
        `${name} ${ref}: ${JSON.stringify(conflicted.problems)}`);
    }
    assert.equal((await apply(conflicted.id)).status, 400);
    assert.deepEqual(await counts(), taken);
    console.log('PASS: device-import / addresses already in use are all reported and nothing changes');

    // 新連線匯入途中多種問題：名稱重複、子系統頁面、非 Modbus 區段一次回報，連線與模組都不留下
    await releaseEndpoint(client, 1);
    const broken = await preview({
      ...body,
      connection: { host: '127.0.0.1', port: 1 },
      equipment: [
        meter(4),
        meter(1),
        meter(5, { subsystemId: 'no-such-subsystem', meter: null }),
        meter(6, { points: [{ area: 'analogInput', offset: 0, settings: settings('溫度', 'uint16', '') }] }),
      ],
    });
    const paths = broken.problems.map((problem) => problem.path);
    for (const prefix of ['equipment[1].', 'equipment[2].', 'equipment[3].points[0]']) {
      assert.ok(paths.some((path) => path.startsWith(prefix)), `${prefix}: ${JSON.stringify(broken.problems)}`);
    }
    const rejected = await apply(broken.id);
    assert.equal(rejected.status, 400);
    assert.ok(Object.keys((await rejected.json()).errors).length >= 3);
    assert.deepEqual(await counts(), taken, '失敗不留下部分資料');
    console.log('PASS: device-import / every problem is reported at once and a failed import leaves no data');

    const audit = await client.query(
      'SELECT "Summary" AS summary FROM scada_audit_events WHERE "Operation" = $1 AND "StatusCode" = 200', ['acquisition.device-import']);
    assert.deepEqual(audit.rows, [{ summary: '匯入 3 台設備、6 個點位' }]);
    console.log('PASS: device-import / applying is audited with the number of devices');
  } finally {
    // 停止採集匯入的位址，避免影響其他情境
    await client.query(`UPDATE scada_points SET enabled = false WHERE device_id IN (
      SELECT d.device_id FROM scada_modbus_devices d JOIN scada_modbus_connections c ON c.id = d.connection_id
      WHERE c.host = '127.0.0.1' AND c.port = $1)`, [slave.port]);
    for (const id of created) await send('DELETE', `/api/equipment/${id}`);
    await slave.close();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'device-import',
  order: 900,
  run: async ({ url, administrator, client }) => verifyDeviceImport(client, url, administrator),
};
