import assert from 'node:assert/strict';
import { once } from 'node:events';
import { energyContext, sleep } from './energy-context.mjs';
import { startSlave } from './equipment-control-points.mjs';
import { addConnection, addModule, waitFor } from './modbus-slave.mjs';

// 規格 meter-history-sampling：水電表依週期與變化門檻留存；其他子系統只在狀態值或通訊品質改變時留存。
// 即時值與警報一律跟著每次讀值。
async function verifyEnergySampling(client, url, administrator) {
  const { send, status, ok, read, addEquipment, enableSubsystem, cleanup } =
    await energyContext(client, url, administrator);
  const slave = startSlave();
  await once(slave.server, 'listening');
  const pageId = crypto.randomUUID();
  let connection;
  let moduleId;
  let lighting;
  const set = value => [0, 1].forEach(address => slave.registers.set(address, value));
  const state = value => slave.registers.set(2, value);
  const counter = value => slave.registers.set(3, value);
  const breaker = value => slave.registers.set(4, value);
  const values = all => all.map(row => row.value);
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
    // 位址一建立就開始採集，先設好初始值
    set(100);
    counter(100);
    connection = await addConnection(client, slave.server.address().port, 500);
    const module = await addModule(client, connection, 1, 'EP-IO', [0, 1, 2, 3, 4]);
    moduleId = module.id;
    const meter = await addEquipment('EP 電表');
    await enableSubsystem('lighting');
    await client.query('INSERT INTO scada_site_pages (id, name, sort_order) VALUES ($1, \'energy-sampling\', 0)', [pageId]);
    await client.query('INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES (\'lighting\', $1)', [pageId]);
    lighting = crypto.randomUUID();
    await status(201, await send('POST', '/api/equipment',
      { id: lighting, name: 'EP 其他設備', subsystemId: 'lighting', pageId }));
    const point = { meter: crypto.randomUUID(), other: crypto.randomUUID(), bit: crypto.randomUUID(),
      counter: crypto.randomUUID(), breaker: crypto.randomUUID() };
    const input = (id, extra = {}, address = 0) => ({ id, name: '功率', addressId: module.points[address],
      decode: { mode: 'registers', format: 'uint16' }, ...extra });
    const publish = (equipment, revision, points) => send('PUT', `/api/equipment/${equipment}/points`,
      { revision, runPointId: null, cardRows: [], points });
    const alarm = { enabled: true, condition: 'above', threshold: 104, text: '功率偏高', level: 1 };
    const counterInput = input(point.counter, {}, 3);
    counterInput.name = '累計電量';
    await status(200, await publish(meter, 0, [input(point.meter, { alarm }), counterInput,
      { id: point.breaker, name: '開關', addressId: module.points[4], decode: { mode: 'registerBit', bit: 0 } }]));
    await ok(await send('PUT', `/api/meters/${meter}`,
      { revision: 0, kind: 'electric', points: [{ pointId: point.counter, item: 'energy' }] }));
    const otherAlarm = { ...alarm, text: '溫度偏高' };
    await status(200, await publish(lighting, 0, [input(point.other, { alarm: otherAlarm }, 1),
      { id: point.bit, name: '運轉', addressId: module.points[2], decode: { mode: 'registerBit', bit: 0 } }]));

    await latest(point.meter, 100);
    await latest(point.other, 100);
    await latest(point.bit, 0);
    // 電表上的狀態點位：週期內的每次變化都留存
    await latest(point.breaker, 0);
    breaker(1);
    await latest(point.breaker, 1);
    breaker(0);
    assert.deepEqual(kept(await latest(point.breaker, 0)), [0, 1, 0]);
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
    // 其他子系統的數值點與暫存器原始位址：連續變動只更新目前值，歷史筆數不增
    for (const id of [point.other, module.points[1], module.points[0]]) {
      const numeric = await latest(id, 150);
      assert.equal(numeric.length, 2, '只有第一筆歷史與目前值');
      assert.deepEqual(values(numeric.filter(row => !row.current_only)), [100]);
    }
    await waitFor(async () => (await read('/api/alarms?state=active')).some(item => JSON.stringify(item).includes('溫度偏高')),
      '其他子系統未留存的讀值仍觸發警報');
    assert.equal((await read(`/api/points/${point.other}/latest`)).value, 150);
    // 狀態點位每次變化都留存
    for (const value of [1, 0, 1]) {
      state(value);
      await latest(point.bit, value);
    }
    assert.deepEqual((await rows(point.bit)).map(row => [row.value, row.current_only]),
      [[0, false], [1, false], [0, false], [1, false]]);

    // 累計讀值在門檻內前進後斷線
    counter(107);
    await latest(point.counter, 107);
    // 通訊品質改變一定留存
    await client.query('UPDATE scada_modbus_connections SET enabled = false WHERE id = $1', [connection]);
    await waitFor(async () => (await rows(point.meter)).at(-1).quality !== 'good', '停用後記一筆');
    assert.equal((await rows(point.meter)).at(-1).current_only, false);
    counter(110);
    await client.query('UPDATE scada_modbus_connections SET enabled = true WHERE id = $1', [connection]);
    await latest(point.meter, 150);
    // 斷線前僅供目前值的正常讀值改為留存，最後一段用量不少算；斷線期間不推算
    const cumulative = await latest(point.counter, 110);
    assert.deepEqual(cumulative.map(row => [row.value, row.current_only]),
      [[100, false], [107, false], [null, false], [110, false]]);
    assert.equal((await read(`/api/meter-usages?kind=electric&range=day&id=${meter}`)).items[0].usage, 7);
    // 數值點：通訊中斷與恢復各留一筆歷史
    const outage = await latest(point.other, 150);
    assert.deepEqual(outage.map(row => [row.value, row.quality === 'good', row.current_only]),
      [[100, true, false], [150, true, false], [null, false, false], [150, true, false]]);

    // 點位自訂週期：數值不變也定期留存；變化門檻自訂 0 只依週期
    await status(400, await publish(meter, 1,
      [input(point.meter, { alarm, history: { periodSec: 4 } }), counterInput]));
    await status(200, await publish(meter, 1,
      [input(point.meter, { alarm, history: { periodSec: 5, changeBy: 0 } }), counterInput]));
    const before = kept(await rows(point.meter)).length;
    set(500);
    await sleep(1500);
    assert.ok(kept(await rows(point.meter)).length <= before + 1);
    await waitFor(async () => kept(await rows(point.meter)).filter(value => value === 500).length >= 2,
      '每 5 秒留存一筆', 200);

    // 其他子系統的數值點位：預設不記錄，選了才依變動或週期留存
    const bitInput = { id: point.bit, name: '運轉', addressId: module.points[2], decode: { mode: 'registerBit', bit: 0 } };
    const record = async (revision, history) => {
      await status(200, await publish(lighting, revision,
        [input(point.other, { alarm: otherAlarm, history }, 1), bitInput]));
      // 新規則在一秒內生效；設備持續讀取，太早改變數值會以舊規則判斷
      await sleep(2000);
    };
    await record(1, { changeBy: 0 });
    for (const value of [501, 502]) {
      set(value);
      await latest(point.other, value);
    }
    assert.deepEqual(kept(await rows(point.other)).slice(-2), [501, 502], '有變動就記錄');
    await record(2, { changeBy: 10 });
    set(505);
    assert.equal((await latest(point.other, 505)).at(-1).current_only, true, '變動未超過門檻');
    set(520);
    assert.equal((await latest(point.other, 520)).at(-1).current_only, false, '變動超過門檻');
    await record(3, { periodSec: 5 });
    set(600);
    await waitFor(async () => kept(await rows(point.other)).filter(value => value === 600).length >= 2,
      '其他數值點每 5 秒留存一筆', 200);
    await record(4, null);
    set(700);
    assert.equal((await latest(point.other, 700)).at(-1).current_only, true, '改回不記錄');
    // 狀態點位不受影響，仍每次變化留存
    state(0);
    assert.equal((await latest(point.bit, 0)).at(-1).current_only, false);
    console.log('PASS: 其他子系統的數值點位可選擇不記錄、固定週期或變動時記錄');

    console.log('PASS: 水電表依週期與變化門檻留存，即時值與警報不受影響');
  } finally {
    await client.query('DELETE FROM scada_meter_sampling_defaults').catch(() => {});
    if (lighting) await send('DELETE', `/api/equipment/${lighting}`);
    await client.query('DELETE FROM scada_site_subsystem_pages WHERE page_id = $1', [pageId]).catch(() => {});
    await client.query('DELETE FROM scada_site_pages WHERE id = $1', [pageId]).catch(() => {});
    await cleanup();
    if (moduleId) await send('DELETE', `/api/acquisition/modules/${moduleId}`);
    if (connection) await send('DELETE', `/api/acquisition/connections/${connection}`);
    await slave.close();
  }
}

export const scenario = {
  name: 'energy-sampling',
  seconds: 25,
  order: 402,
  run: ({ client, url, administrator }) => verifyEnergySampling(client, url, administrator),
};
