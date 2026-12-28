import assert from 'node:assert/strict';
import { startBacnetSlave } from './bacnet-slave.mjs';
import { releaseEndpoint, startSlave, waitFor } from './modbus-slave.mjs';
import { plugLicensedDrive } from './licensing.mjs';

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
  // BACnet 假設備：類比輸入（0）與二進位輸入（3），兩個迴路間距 10
  const bacnetSlave = await startBacnetSlave({
    '0:1': 11.5, '0:2': 100, '3:1': 1, '0:11': 22.5, '0:12': 200, '3:11': 0,
  });
  let bacnetDevice;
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
      module: { unitId: 1, name: '三迴路電表 #1', templateName: '三迴路電表' },
      registerBlock: 32,
      coilBlock: null,
      equipment: [meter(1), meter(2), meter(3)],
    };
    const before = await counts();

    assert.equal((await send('POST', '/api/acquisition/device-imports', body, operator)).status, 403);
    // 超過點位額度時整批拒絕，預覽就說明需要與可用的點數
    const { rows: [{ total: used }] } = await client.query(
      'SELECT count(*)::int AS total FROM scada_points WHERE enabled AND NOT is_calculated');
    const unplug = await plugLicensedDrive(url, administrator, client, used + 1);
    const exceeded = await preview(body);
    assert.match(exceeded.problems[0].message, new RegExp(`點位額度不足：需要 \\d+ 點，授權 ${used + 1} 點`));
    await unplug();
    const planned = await preview(body);
    assert.equal(planned.status, 'preview');
    assert.deepEqual(planned.problems, []);
    assert.deepEqual(planned.summary, { connections: 1, modules: 1, equipment: 3, points: 6 });
    assert.equal((await apply(planned.id, operator)).status, 403);
    assert.deepEqual(await counts(), before, '預覽與被拒的請求不寫入資料');

    const applied = await apply(planned.id);
    assert.equal(applied.status, 200, await applied.clone().text());
    const appliedView = await applied.json();
    assert.deepEqual(appliedView.summary, planned.summary);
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
    assert.equal(appliedView.moduleId, module.id, '回傳建立的模組，畫面才能直接展開');
    // 模組記得選用的設定檔；編輯模組不會改掉
    const moduleView = async () => (await read('/api/acquisition/connections'))
      .flatMap((item) => item.modules).find((item) => item.id === module.id);
    assert.equal((await moduleView()).templateName, '三迴路電表');
    // ② 只建立模組與通訊位址，留到③再分配。
    const only = {
      connection: { id: module.connection_id },
      module: { name: '通訊測試', unitId: 45, templateName: '通訊範例' },
      addresses: [{ area: 'holdingRegister', offset: 0 }, { area: 'coil', offset: 1 }],
    };
    const base = await counts();
    const proposed = await preview(only);
    assert.deepEqual(proposed.problems, []);
    assert.deepEqual(proposed.summary, { connections: 0, modules: 1, equipment: 0, points: 0 });
    for (const invalid of [
      { ...only, addresses: [] },
      { ...only, addresses: [...only.addresses, { area: 'coil', offset: 65536 }] },
      { ...only, addresses: [{ area: 'bad', offset: 1 }] },
      { ...only, equipment: body.equipment },
      { ...only, module: { id: module.id } },
    ]) {
      const rejected = await preview(invalid);
      assert.ok(rejected.problems.length);
      assert.notEqual((await apply(rejected.id)).status, 200);
    }
    assert.deepEqual(await counts(), base);
    const done = await apply(proposed.id);
    assert.equal(done.status, 200, await done.clone().text());
    const onlyId = (await done.json()).moduleId;
    const savedModule = (await read('/api/acquisition/connections')).flatMap(c => c.modules).find(m => m.id === onlyId);
    assert.deepEqual([savedModule.templateName, savedModule.addressCount, savedModule.usedCount], ['通訊範例', 2, 0]);
    assert.equal((await counts()).equipment, base.equipment);
    assert.ok((await send('DELETE', '/api/acquisition/modules/' + onlyId)).ok);
    console.log('PASS: 只建通訊模組與位址，錯誤時整批不建立');

    const renamed = await send('PUT', `/api/acquisition/modules/${module.id}`, { name: 'B1 電表', unitId: 1, registerBlock: 32 });
    assert.equal(renamed.status, 200, await renamed.clone().text());
    assert.deepEqual([(await moduleView()).name, (await moduleView()).templateName], ['B1 電表', '三迴路電表']);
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
      'SELECT summary FROM scada_audit_events WHERE operation = $1 AND status_code = 200', ['acquisition.device-import']);
    assert.deepEqual(audit.rows.map(row => row.summary).sort(), ['匯入 3 台設備、6 個點位', '建立通訊模組與位址'].sort());
    console.log('PASS: device-import / applying is audited with the number of devices');

    const bacnetCounts = async () => ({
      ...await counts(),
      bacnet: (await client.query('SELECT count(*)::int AS count FROM scada_bacnet_devices')).rows[0].count,
    });
    const object = (name, area, offset, decode, meterItem = null) => ({
      area, offset, meterItem, settings: { ...settings(name, 'uint16', ''), decode },
    });
    const analog = { mode: 'analog', decimalPlaces: 1 };
    const loop = (index, extra = {}) => ({
      name: `B1 BACnet 電表-${index}`, subsystemId: 'energy', pageId: null, meter: { kind: 'electric' },
      points: [
        object('功率', 'analogInput', (index - 1) * 10 + 1, analog, 'power'),
        object('電量', 'analogInput', (index - 1) * 10 + 2, analog, 'energy'),
        object('運轉', 'binaryInput', (index - 1) * 10 + 1, { mode: 'direct' }),
      ],
      ...extra,
    });
    const bacnetBody = {
      bacnet: { host: '127.0.0.1', port: bacnetSlave.port, name: '兩迴路電表 127.0.0.1' },
      equipment: [loop(1), loop(2)],
    };
    const empty = await bacnetCounts();
    const bacnetPlanned = await preview(bacnetBody);
    assert.deepEqual(bacnetPlanned.problems, []);
    assert.deepEqual(bacnetPlanned.summary, { connections: 0, modules: 1, equipment: 2, points: 6 });
    assert.deepEqual(await bacnetCounts(), empty, '預覽不寫入資料');
    const bacnetApplied = await apply(bacnetPlanned.id);
    assert.equal(bacnetApplied.status, 200, await bacnetApplied.clone().text());

    const device = (await read('/api/acquisition/bacnet-devices')).find((item) => item.port === bacnetSlave.port);
    assert.deepEqual([device.name, device.host, device.objectCount, device.usedCount],
      ['兩迴路電表 127.0.0.1', '127.0.0.1', 6, 6]);
    bacnetDevice = device.id;
    const objects = await read(`/api/acquisition/bacnet-devices/${bacnetDevice}/objects`);
    assert.deepEqual(objects.map((item) => item.ref), ['BI-1', 'BI-11', 'AI-1', 'AI-2', 'AI-11', 'AI-12']);
    const bacnetMeters = (await read('/api/meters')).filter((item) => item.moduleId === bacnetDevice);
    assert.equal(bacnetMeters.length, 2);
    created.push(...bacnetMeters.map((item) => item.equipmentId));
    const secondLoop = bacnetMeters.find((item) => item.name === 'B1 BACnet 電表-2');
    for (const [item, expected] of [['power', 22.5], ['energy', 200]]) {
      const { pointId } = secondLoop.points.find((point) => point.item === item);
      await waitFor(async () => {
        const response = await send('GET', `/api/points/${pointId}/latest`);
        return response.ok && (await response.json()).value === expected;
      }, `匯入的 BACnet ${item} 讀值應為 ${expected}`, 200);
    }
    console.log('PASS: device-import / one request creates the BACnet device, objects, meters and points');

    // 主機與埠重複、類型不正確：一次列出
    const full = await bacnetCounts();
    const wrongType = loop(4, { points: [object('溫度', 'holdingRegister', 0, analog)] });
    const duplicated = await preview({ ...bacnetBody, equipment: [loop(3), wrongType] });
    const duplicatedPaths = duplicated.problems.map((problem) => problem.path);
    assert.ok(duplicatedPaths.includes('bacnet'), JSON.stringify(duplicated.problems));
    assert.ok(duplicatedPaths.includes('equipment[1].points[0]'), JSON.stringify(duplicated.problems));
    assert.equal((await apply(duplicated.id)).status, 400);
    assert.deepEqual(await bacnetCounts(), full);

    // 既有設備上物件已被其他點位使用、類型不正確：全部列出，新的物件也不留下
    const reused = await preview({
      bacnet: { id: bacnetDevice },
      equipment: [
        loop(1, { name: 'BACnet 重複-1' }),
        loop(2, { name: 'BACnet 重複-2' }),
        loop(5, { name: 'BACnet 新迴路' }),
        wrongType,
      ],
    });
    for (const [name, ref] of [['BACnet 重複-1', 'AI-1'], ['BACnet 重複-2', 'AI-11']]) {
      assert.ok(reused.problems.some((problem) => problem.message.includes(name) && problem.message.includes(`（${ref}）`)),
        `${name} ${ref}: ${JSON.stringify(reused.problems)}`);
    }
    assert.ok(reused.problems.some((problem) => problem.path === 'equipment[3].points[0]'), JSON.stringify(reused.problems));
    assert.equal((await apply(reused.id)).status, 400);
    assert.deepEqual(await bacnetCounts(), full, '失敗不留下部分資料');
    console.log('PASS: device-import / BACnet duplicate endpoint, used objects and wrong types leave no data');

    // OpenSpec improve-module-setup / 把現有設備存成設定檔：完整設定一起帶入，暫時識別碼換成正式識別碼
    const point = (name, decode, extra = {}) => ({ ...settings(name, 'uint16', ''), decode, ...extra });
    const running = point('運轉', { mode: 'registerBit', bit: 0 }, { offText: '停止', onText: '運轉' });
    const faultAlarm = { enabled: true, condition: 'on', threshold: null, text: '重大-情境水泵-故障', level: 1, armingSwitch: false };
    const fault = point('故障', { mode: 'registerBit', bit: 1, invert: true },
      { offText: '正常', onText: '故障', alarm: faultAlarm });
    const command = point('啟停', { mode: 'codeMap' }, {
      writable: true, feedbackPointId: running.id,
      states: [{ code: 0, text: '停止' }, { code: 1, text: '啟動', isOn: true }],
    });
    const decimals = crypto.randomUUID();
    const flow = point('流量', { ...settings('', 'uint16', '').decode, decimalPlacesSourceId: decimals },
      { unit: 'm³/h', history: { periodSec: 60, changeBy: null } });
    const second2 = crypto.randomUUID();
    const mode = point('模式', { mode: 'bitCombo', additionalAddressIds: [second2] },
      { states: [{ code: 0, text: '停用' }, { code: 1, text: '自動' }, { code: 2, text: '手動' }, { code: 3, text: '遠端' }] });
    const pump = {
      connection: { host: '127.0.0.1', port: slave.port }, module: { unitId: 7, name: '情境水泵' }, registerBlock: 32, coilBlock: null,
      equipment: [{
        name: '情境水泵', subsystemId: 'energy', pageId: null, runPointId: running.id,
        points: [
          { area: 'holdingRegister', offset: 10, settings: running },
          { area: 'holdingRegister', offset: 10, settings: fault },
          { area: 'holdingRegister', offset: 20, settings: command },
          { area: 'holdingRegister', offset: 30, settings: flow, related: [{ id: decimals, area: 'holdingRegister', offset: 31 }] },
          { area: 'coil', offset: 0, settings: mode, related: [{ id: second2, area: 'coil', offset: 1 }] },
        ],
      }],
    };
    pump.connection = { id: module.connection_id };
    const wrong = structuredClone(pump);
    wrong.equipment[0].points[3].related[0].offset = 65536;
    assert.match((await preview(wrong)).problems[0].message, /第 4 個點位的區段或位址不正確/);
    const pumpPreview = await preview(pump);
    assert.deepEqual(pumpPreview.problems, []);
    const pumpApplied = await apply(pumpPreview.id);
    assert.equal(pumpApplied.status, 200, await pumpApplied.clone().text());
    const pumpModule = (await pumpApplied.json()).moduleId;
    const { rows: [pumpRow] } = await client.query("SELECT id FROM scada_equipment WHERE name = '情境水泵'");
    created.push(pumpRow.id);
    const { rows: places } = await client.query(`SELECT m.point_id AS id, m.area, m.address FROM scada_modbus_points m
      JOIN scada_points p ON p.id = m.point_id WHERE p.device_id = $1`, [pumpModule]);
    const placeOf = (id) => { const found = places.find((item) => item.id === id); return `${found.area}:${found.address}`; };
    const saved = await read(`/api/equipment/${pumpRow.id}/points`);
    const byName = Object.fromEntries(saved.points.map((item) => [item.name, item]));
    assert.equal(saved.runPointId, byName['運轉'].id);
    assert.equal(byName['啟停'].feedbackPointId, byName['運轉'].id);
    assert.ok(saved.points.every((item) => pump.equipment[0].points.every((sent) => sent.settings.id !== item.id)));
    assert.deepEqual([placeOf(byName['運轉'].addressId), placeOf(byName['故障'].addressId)],
      ['holdingRegister:10', 'holdingRegister:10'], '同一暫存器的兩個位元');
    assert.deepEqual([byName['故障'].decode.bit, byName['故障'].decode.invert, byName['故障'].onText], [1, true, '故障']);
    assert.deepEqual([byName['故障'].alarm.level, byName['故障'].alarm.text], [1, faultAlarm.text]);
    assert.equal(placeOf(byName['流量'].decode.decimalPlacesSourceId), 'holdingRegister:31');
    assert.equal(byName['流量'].history.periodSec, 60);
    assert.deepEqual(byName['模式'].decode.additionalAddressIds.map(placeOf), ['coil:1']);
    console.log('PASS: device-templates / 匯入帶上解碼、警報、歷史儲存、實際值與運轉狀態點位');
  } finally {
    // 停止採集匯入的位址，避免影響其他情境
    await client.query(`UPDATE scada_points SET enabled = false WHERE device_id IN (
      SELECT d.device_id FROM scada_modbus_devices d JOIN scada_modbus_connections c ON c.id = d.connection_id
      WHERE c.host = '127.0.0.1' AND c.port = $1)`, [slave.port]);
    for (const id of created) await send('DELETE', `/api/equipment/${id}`);
    if (bacnetDevice) await send('DELETE', `/api/acquisition/bacnet-devices/${bacnetDevice}`);
    bacnetSlave.close();
    await slave.close();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'device-import',
  order: 900,
  run: async ({ url, administrator, client }) => verifyDeviceImport(client, url, administrator),
};
