import assert from 'node:assert/strict';
import { once } from 'node:events';
import { startSlave } from './equipment-control-points.mjs';
import { addConnection, addModule } from './modbus-slave.mjs';
import { roleBody } from './role-fixtures.mjs';

const password = 'EnergyMeter2026!';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// 規格 energy-virtual-meters、meter-card-display：虛擬電表與每台表的設定。
async function verifyEnergyMeters(client, url, administrator) {
  const send = (method, path, body, cookie = administrator) => fetch(url + path, {
    method, headers: { ...(cookie ? { Cookie: cookie } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const status = async (expected, response) => {
    assert.equal(response.status, expected, await response.clone().text());
    return response;
  };
  const ok = async (response, expected = 200) => (await status(expected, response)).json();
  const read = async (path, cookie = administrator) => ok(await send('GET', path, undefined, cookie));
  const signIn = async account => {
    for (let attempt = 0; attempt < 40; attempt++) {
      const response = await send('POST', '/api/sessions', account, '');
      if (response.status !== 429) {
        await status(204, response);
        return response.headers.get('set-cookie').split(';')[0];
      }
      await sleep(2000);
    }
    return assert.fail('登入次數限制');
  };

  const slave = startSlave();
  await once(slave.server, 'listening');
  const equipment = [];
  const virtualIds = [];
  const users = [];
  let connection;
  let moduleId;
  const createdSubsystem = await client.query(
    "INSERT INTO site_subsystems (id, enabled, sort_order) VALUES ('energy', true, 0) ON CONFLICT (id) DO NOTHING");
  try {
    connection = await addConnection(client, slave.server.address().port, 500);
    const module = await addModule(client, connection, 1, 'EM-IO', [0, 1, 2, 3, 4, 5], false);
    moduleId = module.id;
    const addresses = module.points;
    const addEquipment = async (name, subsystemId = 'energy') => {
      const id = crypto.randomUUID();
      await status(201, await send('POST', '/api/equipment', { id, name, subsystemId }));
      equipment.push(id);
      return id;
    };
    const meterA = await addEquipment('EM 電表 A');
    const meterB = await addEquipment('EM 電表 B');
    const water = await addEquipment('EM 水表');
    const point = { a: crypto.randomUUID(), aEnergy: crypto.randomUUID(), b: crypto.randomUUID(), w: crypto.randomUUID() };
    const input = (id, name, address) => ({ id, name, addressId: address,
      decode: { mode: 'registers', format: 'uint16' } });
    await status(200, await send('PUT', `/api/equipment/${meterA}/points`, {
      revision: 0, runPointId: null, cardRows: [],
      points: [input(point.a, '功率', addresses[0]), input(point.aEnergy, '累計電量', addresses[1])],
    }));
    await status(200, await send('PUT', `/api/equipment/${meterB}/points`, {
      revision: 0, runPointId: null, cardRows: [], points: [input(point.b, '功率', addresses[2])],
    }));

    // 每台表的設定：未設定過視為電表、全部項目
    const initial = await read(`/api/meters/${meterA}`);
    assert.deepEqual([initial.revision, initial.kind, initial.items, initial.display, initial.points],
      [0, 'electric', null, null, []]);
    const settings = {
      revision: 0, kind: 'electric', moduleId, items: ['voltage', 'power', 'energy'], display: ['energy', 'power'],
      points: [{ pointId: point.a, item: 'power' }, { pointId: point.aEnergy, item: 'energy' }],
    };
    const saved = await ok(await send('PUT', `/api/meters/${meterA}`, settings));
    assert.equal(saved.revision, 1);
    // 顯示順序固定依項目順序
    assert.deepEqual(saved.display, ['power', 'energy']);
    await status(409, await send('PUT', `/api/meters/${meterA}`, settings));
    for (const broken of [
      { display: [] }, { display: ['flow'] }, { kind: 'gas' }, { moduleId: crypto.randomUUID() },
      { points: [{ pointId: point.b, item: 'power' }] },
      { points: [{ pointId: point.a, item: 'power' }, { pointId: point.aEnergy, item: 'power' }] },
    ]) await status(400, await send('PUT', `/api/meters/${meterA}`, { ...settings, revision: 1, ...broken }));
    await status(404, await send('PUT', `/api/meters/${crypto.randomUUID()}`, settings));
    await ok(await send('PUT', `/api/meters/${water}`, { revision: 0, kind: 'water', points: [] }));
    const meters = await read('/api/meters');
    assert.deepEqual(meters.find(item => item.equipmentId === water).kind, 'water');
    assert.ok((await read('/api/meters?kind=electric')).every(item => item.kind === 'electric'));

    // 虛擬電表
    const hvac = crypto.randomUUID();
    const all = crypto.randomUUID();
    const virtual = (name, memberIds, revision = 0, items = null) => ({ revision, name, memberIds, items });
    const put = (id, body, cookie) => send('PUT', `/api/virtual-meters/${id}`, body, cookie);
    virtualIds.push(hvac, all);
    const created = await ok(await put(hvac, virtual('EM 空調', [meterA])));
    assert.deepEqual([created.revision, created.items, created.memberIds], [1, ['power', 'energy'], [meterA]]);
    await ok(await put(all, virtual('EM 全部', [meterA, meterB], 0, ['power'])));
    for (const [body, expected] of [
      [virtual('EM 空調', [meterA]), 409], [virtual(' ', [meterA]), 400], [virtual('EM 空', []), 400],
      [virtual('EM 水', [water]), 400], [virtual('EM 無', [crypto.randomUUID()]), 400],
      [virtual('EM 無項目', [meterA], 0, []), 400],
    ]) await status(expected, await put(crypto.randomUUID(), body));
    await status(409, await put(hvac, virtual('EM 空調改', [meterA])));
    await ok(await put(hvac, virtual('EM 空調', [meterB], 1)));
    assert.deepEqual((await read(`/api/virtual-meters/${hvac}`)).memberIds, [meterB]);
    assert.equal((await read('/api/virtual-meters')).filter(item => virtualIds.includes(item.id)).length, 2);

    // 查看需能源子系統查看權，寫入需工程權限
    const createUser = async (username, subsystems) => {
      await status(200, await send('PUT', `/api/roles/${username}-role`, roleBody(username, { subsystems })));
      await status(201, await send('POST', '/api/accounts', { username, password, role: 'viewer' }));
      users.push(username);
      await status(200, await send('PUT', `/api/accounts/${username}/role`, { roleId: username + '-role' }));
      return signIn({ username, password });
    };
    const viewer = await createUser('em-viewer', [{ id: 'energy', actions: ['view'] }]);
    const outsider = await createUser('em-outsider', [{ id: 'lighting', actions: ['view'] }]);
    for (const path of ['/api/meters', `/api/meters/${meterA}`, '/api/virtual-meters', `/api/virtual-meters/${hvac}`]) {
      await status(200, await send('GET', path, undefined, viewer));
      await status(403, await send('GET', path, undefined, outsider));
      await status(401, await send('GET', path, undefined, ''));
    }
    await status(403, await put(hvac, virtual('EM 空調', [meterA], 2), viewer));
    await status(403, await send('PUT', `/api/meters/${meterA}`, { ...settings, revision: 1 }, viewer));
    await status(403, await send('DELETE', `/api/virtual-meters/${hvac}?revision=2`, undefined, viewer));

    // 稽核
    const audited = await client.query(
      `SELECT DISTINCT "Operation" AS operation FROM scada_audit_events WHERE "Operation" LIKE 'energy.%' ORDER BY 1`);
    assert.deepEqual(audited.rows.map(row => row.operation), ['energy.meter-settings', 'energy.virtual-meter-delete', 'energy.virtual-meter-settings']);

    // 刪除設備時成員自動移除
    await status(204, await send('DELETE', `/api/equipment/${meterB}`));
    equipment.splice(equipment.indexOf(meterB), 1);
    assert.deepEqual((await read(`/api/virtual-meters/${all}`)).memberIds, [meterA]);
    await status(409, await send('DELETE', `/api/virtual-meters/${all}?revision=9`));
    await status(204, await send('DELETE', `/api/virtual-meters/${all}?revision=1`));
    await status(404, await send('GET', `/api/virtual-meters/${all}`));

    console.log('PASS: 水電表與虛擬電表設定');
  } finally {
    await client.query('DELETE FROM scada_virtual_meters WHERE id = ANY($1::uuid[])', [virtualIds]).catch(() => {});
    for (const id of equipment) await send('DELETE', `/api/equipment/${id}`);
    for (const username of users) {
      await send('DELETE', `/api/accounts/${username}`);
      await send('DELETE', `/api/roles/${username}-role`);
    }
    if (moduleId) await send('DELETE', `/api/acquisition/modules/${moduleId}`);
    if (connection) await send('DELETE', `/api/acquisition/connections/${connection}`);
    if (createdSubsystem.rowCount === 1) await client.query("DELETE FROM site_subsystems WHERE id = 'energy'");
    slave.server.close();
  }
}

export const scenario = {
  name: 'energy-meters',
  order: 400,
  run: ({ client, url, administrator }) => verifyEnergyMeters(client, url, administrator),
};
