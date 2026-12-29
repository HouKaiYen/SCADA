import assert from 'node:assert/strict';
import { startBacnetSlave } from './bacnet-slave.mjs';
import { energyContext } from './energy-context.mjs';
import { waitFor } from './modbus-slave.mjs';

const root = '/api/acquisition/bacnet-devices';
const objectPath = '/api/acquisition/bacnet-objects/';

// OpenSpec add-bacnet-objects / 設備維護、物件、分配為設備點位、保存與權限。
async function verifyBacnetConfiguration(client, url, administrator) {
  const { send, ok, status, read, addEquipment, removeEquipment, createUser, cleanup } =
    await energyContext(client, url, administrator);
  const slave = await startBacnetSlave({ '0:1': 7.23, '3:1': 1, '19:1': 2, '4:1': 0 });
  const devices = [];
  const add = async body => {
    const device = await ok(await send('POST', root, body), 201);
    devices.push(device.id);
    return device;
  };
  const refused = async (expected, response) => (await status(expected, response)).json();
  const objectsOf = id => read(`${root}/${id}/objects`);
  try {
    // 權限：未登入 401，操作員 403 且資料不變
    assert.equal((await send('GET', root, undefined, '')).status, 401);
    const operator = await createUser('bacnet-viewer', [{ id: 'energy', actions: ['view'] }]);
    const before = await read(root);
    await status(403, await send('GET', root, undefined, operator));
    await status(403, await send('POST', root, { name: '越權', host: '10.9.9.9' }, operator));
    assert.deepEqual(await read(root), before);
    console.log('PASS: bacnet / operators cannot read or change BACnet devices');

    // 新增：預設連接埠與無資料狀態，識別碼可由前端產生
    const chosen = crypto.randomUUID();
    const chiller = await add({ id: chosen, name: ' 冰水主機 CH-02 ', host: '192.0.2.12' });
    assert.deepEqual(chiller, {
      id: chosen, name: '冰水主機 CH-02', host: '192.0.2.12', port: 47808, roundPauseMs: 100, objectCount: 0, usedCount: 0, status: 'noData',
    });
    assert.equal((await refused(409, await send('POST', root, { id: chosen, name: '重複識別碼', host: '192.0.2.13' }))).code,
      'duplicateId');
    for (const [field, body] of [
      ['name', { name: ' ', host: '192.0.2.14' }], ['host', { name: '甲', host: 'chiller.local' }],
      ['host', { name: '甲', host: '10.1' }], ['host', { name: '甲', host: '::1' }],
      ['port', { name: '甲', host: '192.0.2.14', port: 0 }], ['port', { name: '甲', host: '192.0.2.14', port: 65536 }],
      ['roundPauseMs', { name: '甲', host: '192.0.2.14', roundPauseMs: 70000 }],
    ]) {
      assert.ok((await refused(400, await send('POST', root, body))).errors[field], field);
    }
    const taken = await refused(409, await send('POST', root, { name: '同位址', host: '192.0.2.12', port: 47808 }));
    assert.equal(taken.code, 'duplicateEndpoint');
    assert.match(taken.detail, /冰水主機 CH-02/);
    // 同時新增相同位址，只有一台成功
    const race = await Promise.all([1, 2].map(number =>
      send('POST', root, { name: `同時 ${number}`, host: '192.0.2.15' })));
    assert.deepEqual(race.map(response => response.status).sort(), [201, 409]);
    devices.push((await race.find(response => response.status === 201).json()).id);
    const renamed = await ok(await send('PUT', `${root}/${chosen}`, { name: '冰水主機', host: '127.0.0.1', port: slave.port }));
    assert.deepEqual([renamed.name, renamed.host, renamed.port], ['冰水主機', '127.0.0.1', slave.port]);
    await status(404, await send('PUT', `${root}/${crypto.randomUUID()}`, { name: '無', host: '192.0.2.16' }));
    console.log('PASS: bacnet / devices are validated, saved with defaults and never share an endpoint');

    // 物件：九種類型、重複略過、編號範圍、單次 500 個
    const ids = Object.fromEntries(['AI-1', 'BI-1', 'MSV-1', 'BO-1', 'BV-max'].map(ref => [ref, crypto.randomUUID()]));
    const addObjects = objects => send('POST', `${root}/${chosen}/objects`, { objects });
    assert.deepEqual(await ok(await addObjects([
      { id: ids['AI-1'], type: 'analogInput', instance: 1, note: '出水溫度' },
      { id: ids['BI-1'], type: 'binaryInput', instance: 1 },
      { id: ids['MSV-1'], type: 'multiStateValue', instance: 1 },
      { id: ids['BO-1'], type: 'binaryOutput', instance: 1 },
      { id: ids['BV-max'], type: 'binaryValue', instance: 4194302 },
      { type: 'binaryInput', instance: 1 },
    ])), { added: 5, skipped: 1 });
    assert.deepEqual((await objectsOf(chosen)).map(item => [item.ref, item.type, item.instance, item.note, item.enabled]), [
      ['BI-1', 'binaryInput', 1, '', false], ['BO-1', 'binaryOutput', 1, '', false],
      ['BV-4194302', 'binaryValue', 4194302, '', false], ['AI-1', 'analogInput', 1, '出水溫度', false],
      ['MSV-1', 'multiStateValue', 1, '', false],
    ]);
    for (const objects of [
      [], [{ type: 'device', instance: 1 }], [{ type: 'analogInput', instance: 4194303 }],
      [{ type: 'analogInput', instance: -1 }],
      Array.from({ length: 501 }, (_, index) => ({ type: 'analogValue', instance: index })),
    ]) {
      await status(400, await addObjects(objects));
    }
    assert.equal((await objectsOf(chosen)).length, 5);
    assert.equal((await ok(await send('PATCH', objectPath + ids['BO-1'], { note: '啟停' }))).note, '啟停');
    await status(204, await send('DELETE', objectPath + ids['BV-max']));
    await status(404, await send('DELETE', objectPath + ids['BV-max']));
    console.log('PASS: bacnet / objects are added in batches, skipping duplicates and rejecting invalid ones');

    // 分配為設備點位：解碼方式由物件類型決定
    const equipment = await addEquipment('BACnet 冰水主機');
    const point = (name, ref, decode, more = {}) => ({ id: crypto.randomUUID(), name, addressId: ids[ref], decode, ...more });
    const publish = points => send('PUT', `/api/equipment/${equipment}/points`,
      { revision: 0, runPointId: null, cardRows: [], points });
    const states = [{ code: 1, text: '冷氣' }, { code: 2, text: '送風' }];
    for (const wrong of [
      point('類比用暫存器解碼', 'AI-1', { mode: 'registers', format: 'uint16' }),
      point('類比用位元解碼', 'AI-1', { mode: 'direct' }),
      point('位元用類比解碼', 'BI-1', { mode: 'analog', decimalPlaces: 1 }),
      point('小數位過多', 'AI-1', { mode: 'analog', decimalPlaces: 7 }),
      point('輸入物件不可控制', 'BI-1', { mode: 'direct' }, { writable: true }),
      point('多狀態自 1 起', 'MSV-1', { mode: 'codeMap' }, { states: [{ code: 0, text: '停' }, ...states] }),
    ]) {
      await status(400, await publish([wrong]));
    }
    const temperature = point('冰水出水溫度', 'AI-1', { mode: 'analog', decimalPlaces: 1 }, {
      unit: '℃', alarm: { enabled: true, condition: 'above', threshold: 5, text: '出水溫度過高', level: 3 },
    });
    const running = point('運轉', 'BI-1', { mode: 'direct', invert: true });
    const mode = point('運轉模式', 'MSV-1', { mode: 'codeMap' }, { states });
    const start = point('啟停', 'BO-1', { mode: 'direct' }, { writable: true });
    await ok(await publish([temperature, running, mode, start]));
    const saved = (await read(`/api/equipment/${equipment}/points`)).points.find(item => item.id === temperature.id);
    assert.deepEqual([saved.decode.mode, saved.decode.decimalPlaces], ['analog', 1]);
    const latest = async id => (await client.query(
      'SELECT value, quality FROM scada_point_samples WHERE point_id = $1 ORDER BY sampled_at DESC LIMIT 1', [id])).rows[0];
    await waitFor(async () => (await latest(temperature.id))?.quality === 'good'
      && (await latest(running.id))?.quality === 'good' && (await latest(mode.id))?.quality === 'good', 'BACnet 點位應有讀值');
    assert.equal(Math.round((await latest(temperature.id)).value * 100) / 100, 7.23);
    assert.equal((await latest(running.id)).value, 0);
    assert.equal((await latest(mode.id)).value, 2);
    await waitFor(async () => (await client.query('SELECT 1 FROM scada_alarm_events WHERE point_id = $1', [temperature.id])).rowCount > 0,
      '高於門檻應發出警報');
    console.log('PASS: bacnet / objects decode by type into equipment points with alarms');

    // 清單帶出物件數、使用數與通訊狀態
    const listed = (await read(root)).find(item => item.id === chosen);
    assert.deepEqual([listed.objectCount, listed.usedCount, listed.status], [4, 4, 'online']);

    // 使用中不可刪除，移除設備後才可刪除並連帶刪除物件
    assert.equal((await refused(409, await send('DELETE', `${root}/${chosen}`))).code, 'inUse');
    assert.equal((await refused(409, await send('DELETE', objectPath + ids['AI-1']))).code, 'inUse');
    assert.equal((await objectsOf(chosen)).length, 4);
    assert.ok(!slave.requests.includes(15) && !slave.requests.includes(16), '不可寫入 BACnet 設備');
    await removeEquipment(equipment);
    await status(204, await send('DELETE', `${root}/${chosen}`));
    await status(404, await send('GET', `${root}/${chosen}/objects`));
    assert.equal((await client.query('SELECT 1 FROM scada_points WHERE id = ANY($1::uuid[])', [Object.values(ids)])).rowCount, 0);
    console.log('PASS: bacnet / objects in use protect their device; unused devices delete with their objects');

    const audit = await read('/api/audit?limit=200');
    for (const [operation, outcome] of [['bacnetDevice.create', '201'], ['bacnetDevice.create', '403'],
      ['bacnetDevice.create', '409'], ['bacnetDevice.update', '200'], ['bacnetDevice.delete', '204'],
      ['bacnetObject.create', '200'], ['bacnetObject.delete', '409']]) {
      assert.ok(audit.some(event => event.operation === 'acquisition.' + operation && event.outcome === outcome),
        `${operation} ${outcome}`);
    }
    console.log('PASS: bacnet / accepted and rejected changes are audited');
  } finally {
    await cleanup();
    for (const id of devices) await send('DELETE', `${root}/${id}`);
    slave.close();
  }
}

export const scenario = {
  name: 'bacnet-configuration',
  order: 331,
  run: ({ url, administrator, client }) => verifyBacnetConfiguration(client, url, administrator),
};
