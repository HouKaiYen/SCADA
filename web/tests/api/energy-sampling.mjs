import assert from 'node:assert/strict';
import { once } from 'node:events';
import { energyContext, sleep } from './energy-context.mjs';
import { startSlave } from './equipment-control-points.mjs';
import { addConnection, addModule, waitFor } from './modbus-slave.mjs';

// 規格 meter-history-sampling：水電表依週期與變化門檻留存，即時值與警報仍跟著每次讀值；其他點位照舊。
async function verifyEnergySampling(client, url, administrator) {
  const { send, status, ok, read, addEquipment, cleanup } = await energyContext(client, url, administrator);
  const slave = startSlave();
  await once(slave.server, 'listening');
  const pageId = crypto.randomUUID();
  let connection;
  let moduleId;
  let lighting;
  const set = value => [0, 1].forEach(address => slave.registers.set(address, value));
  const rows = async point => (await client.query(
    'SELECT value, quality, current_only FROM scada_point_samples WHERE point_id = $1 ORDER BY sampled_at', [point])).rows;
  const latest = async (point, value) => waitFor(async () => {
    const all = await rows(point);
    return all.at(-1)?.value === value && all;
  }, `點位讀到 ${value}`);
  const kept = all => all.filter(row => !row.current_only).map(row => row.value);
  try {
    await status(200, await send('PUT', '/api/meter-sampling-defaults',
      { revision: 0, periodSec: 3600, changeBy: 10 }));
    connection = await addConnection(client, slave.server.address().port, 500);
    const module = await addModule(client, connection, 1, 'EP-IO', [0, 1]);
    moduleId = module.id;
    const meter = await addEquipment('EP 電表');
    await client.query('INSERT INTO site_subsystems (id, enabled, sort_order) VALUES (\'lighting\', true, 0) ON CONFLICT DO NOTHING');
    await client.query('INSERT INTO site_pages (id, name, sort_order) VALUES ($1, \'energy-sampling\', 0)', [pageId]);
    await client.query('INSERT INTO site_subsystem_pages (subsystem_id, page_id) VALUES (\'lighting\', $1)', [pageId]);
    lighting = crypto.randomUUID();
    await status(201, await send('POST', '/api/equipment',
      { id: lighting, name: 'EP 其他設備', subsystemId: 'lighting', pageId }));
    const point = { meter: crypto.randomUUID(), other: crypto.randomUUID() };
    const input = (id, extra = {}, address = 0) => ({ id, name: '功率', addressId: module.points[address],
      decode: { mode: 'registers', format: 'uint16' }, ...extra });
    set(100);
    const publish = (equipment, revision, points) => send('PUT', `/api/equipment/${equipment}/points`,
      { revision, runPointId: null, cardRows: [], points });
    const alarm = { enabled: true, condition: 'above', threshold: 104, text: '功率偏高', level: 1 };
    await status(200, await publish(meter, 0, [input(point.meter, { alarm })]));
    await status(200, await publish(lighting, 0, [input(point.other, {}, 1)]));

    await latest(point.meter, 100);
    await latest(point.other, 100);
    // 變化未超過門檻：即時值與警報照常更新，但不留存歷史
    set(105);
    let all = await latest(point.meter, 105);
    assert.deepEqual(kept(all), [100]);
    await waitFor(async () => (await read('/api/alarms?state=active')).some(item => JSON.stringify(item).includes('功率偏高')),
      '未留存的讀值仍觸發警報');
    set(107);
    all = await latest(point.meter, 107);
    assert.deepEqual(all.map(row => [row.value, row.current_only]), [[100, false], [107, true]]);
    // 超過門檻立即留存
    set(150);
    all = await latest(point.meter, 150);
    assert.deepEqual(all.map(row => [row.value, row.current_only]), [[100, false], [150, false]]);
    // 其他子系統：每次改變都保存
    assert.deepEqual((await latest(point.other, 150)).map(row => row.value), [100, 105, 107, 150]);

    // 通訊品質改變一定留存
    await client.query('UPDATE scada_modbus_connections SET enabled = false WHERE id = $1', [connection]);
    await waitFor(async () => (await rows(point.meter)).at(-1).quality !== 'good', '停用後記一筆');
    assert.equal((await rows(point.meter)).at(-1).current_only, false);
    await client.query('UPDATE scada_modbus_connections SET enabled = true WHERE id = $1', [connection]);
    await latest(point.meter, 150);

    // 點位自訂週期：數值不變也定期留存；變化門檻自訂 0 只依週期
    await status(400, await publish(meter, 1, [input(point.meter, { alarm, history: { periodSec: 4 } })]));
    await status(200, await publish(meter, 1,
      [input(point.meter, { alarm, history: { periodSec: 5, changeBy: 0 } })]));
    const before = kept(await rows(point.meter)).length;
    set(500);
    await sleep(1500);
    assert.ok(kept(await rows(point.meter)).length <= before + 1);
    await waitFor(async () => kept(await rows(point.meter)).filter(value => value === 500).length >= 2,
      '每 5 秒留存一筆', 200);

    console.log('PASS: 水電表依週期與變化門檻留存，即時值與警報不受影響');
  } finally {
    await client.query('DELETE FROM scada_meter_sampling_defaults').catch(() => {});
    await cleanup();
    if (lighting) await send('DELETE', `/api/equipment/${lighting}`);
    await client.query('DELETE FROM site_subsystem_pages WHERE page_id = $1', [pageId]).catch(() => {});
    await client.query('DELETE FROM site_pages WHERE id = $1', [pageId]).catch(() => {});
    if (moduleId) await send('DELETE', `/api/acquisition/modules/${moduleId}`);
    if (connection) await send('DELETE', `/api/acquisition/connections/${connection}`);
    slave.server.close();
  }
}

export const scenario = {
  name: 'energy-sampling',
  order: 402,
  run: ({ client, url, administrator }) => verifyEnergySampling(client, url, administrator),
};
