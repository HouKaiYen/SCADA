import assert from 'node:assert/strict';
import { once } from 'node:events';
import { startSlave } from './equipment-control-points.mjs';
import { addConnection, addModule } from './modbus-slave.mjs';
import { energyContext } from './energy-context.mjs';

// 規格 energy-virtual-meters、meter-card-display：虛擬電表與每台表的設定。
async function verifyEnergyMeters(client, url, administrator) {
  const { send, status, ok, read, addEquipment, createUser, cleanup, removeEquipment } =
    await energyContext(client, url, administrator);
  const slave = startSlave();
  await once(slave.server, 'listening');
  const virtualIds = [];
  let connection;
  let moduleId;
  try {
    connection = await addConnection(client, slave.server.address().port, 500);
    const module = await addModule(client, connection, 1, 'EM-IO', [0, 1, 2, 3, 4, 5], false);
    moduleId = module.id;
    const addresses = module.points;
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
    // 修改點位內容不影響量測項目的對應；移除點位時一併移除對應
    const pointsOf = async points => ok(await send('PUT', `/api/equipment/${meterA}/points`, {
      revision: (await read(`/api/equipment/${meterA}/points`)).revision, runPointId: null, cardRows: [], points }));
    await pointsOf([input(point.a, '總功率', addresses[0]), input(point.aEnergy, '累計電量', addresses[1])]);
    assert.deepEqual((await read(`/api/meters/${meterA}`)).points, saved.points);
    await pointsOf([input(point.a, '總功率', addresses[0])]);
    assert.deepEqual((await read(`/api/meters/${meterA}`)).points, [{ pointId: point.a, item: 'power' }]);
    await pointsOf([input(point.a, '功率', addresses[0]), input(point.aEnergy, '累計電量', addresses[1])]);
    const restored = await ok(await send('PUT', `/api/meters/${meterA}`, { ...settings, revision: 1 }));
    assert.deepEqual([restored.revision, restored.points], [2, saved.points]);
    // 一個模組三個迴路各自一張卡片；取消勾選的項目移除點位後，位址不再使用、可刪除
    const meterC = await addEquipment('EM 電表 C');
    const c = { power: crypto.randomUUID(), energy: crypto.randomUUID() };
    const pointsOfC = async (revision, points) => ok(await send('PUT', `/api/equipment/${meterC}/points`, {
      revision, runPointId: null, cardRows: [], points }));
    const power = input(c.power, '功率', addresses[3]);
    await pointsOfC(0, [power, input(c.energy, '累計電量', addresses[4])]);
    const circuit = (points, items) => ({ revision: 0, kind: 'electric', moduleId, items, points });
    await ok(await send('PUT', `/api/meters/${meterB}`,
      circuit([{ pointId: point.b, item: 'power' }], ['power'])));
    const three = await ok(await send('PUT', `/api/meters/${meterC}`, circuit(
      [{ pointId: c.power, item: 'power' }, { pointId: c.energy, item: 'energy' }], ['power', 'energy'])));
    assert.deepEqual((await read('/api/meters')).filter(item => item.moduleId === moduleId)
      .map(item => item.equipmentId).sort(), [meterA, meterB, meterC].sort());
    const release = () => send('DELETE', `/api/acquisition/addresses/${addresses[4]}`);
    await status(409, await release());
    await pointsOfC((await read(`/api/equipment/${meterC}/points`)).revision, [power]);
    const trimmed = await ok(await send('PUT', `/api/meters/${meterC}`, {
      ...circuit([{ pointId: c.power, item: 'power' }], ['power']), revision: three.revision }));
    assert.deepEqual([trimmed.items, trimmed.points], [['power'], [{ pointId: c.power, item: 'power' }]]);
    await status(204, await release());
    await removeEquipment(meterC);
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
    assert.deepEqual([created.revision, created.items, created.memberIds], [1, ['power', 'reactivePower', 'powerFactor', 'energy'], [meterA]]);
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
      `SELECT DISTINCT operation FROM scada_audit_events WHERE operation LIKE 'energy.%' ORDER BY 1`);
    assert.deepEqual(audited.rows.map(row => row.operation), ['energy.meter-settings', 'energy.virtual-meter-delete', 'energy.virtual-meter-settings']);

    // 刪除設備時成員自動移除
    await removeEquipment(meterB);
    assert.deepEqual((await read(`/api/virtual-meters/${all}`)).memberIds, [meterA]);
    await status(409, await send('DELETE', `/api/virtual-meters/${all}?revision=9`));
    await status(204, await send('DELETE', `/api/virtual-meters/${all}?revision=1`));
    await status(404, await send('GET', `/api/virtual-meters/${all}`));

    console.log('PASS: 水電表與虛擬電表設定');
  } finally {
    await client.query('DELETE FROM scada_virtual_meters WHERE id = ANY($1::uuid[])', [virtualIds]).catch(() => {});
    await cleanup();
    if (moduleId) await send('DELETE', `/api/acquisition/modules/${moduleId}`);
    if (connection) await send('DELETE', `/api/acquisition/connections/${connection}`);
    await slave.close();
  }
}

export const scenario = {
  name: 'energy-meters',
  order: 400,
  run: ({ client, url, administrator }) => verifyEnergyMeters(client, url, administrator),
};
