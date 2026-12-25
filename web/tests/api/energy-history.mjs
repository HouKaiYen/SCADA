import assert from 'node:assert/strict';
import { once } from 'node:events';
import { energyContext, sleep } from './energy-context.mjs';
import { startSlave } from './equipment-control-points.mjs';
import { addConnection, addModule } from './modbus-slave.mjs';

const hour = 3_600_000;

// 規格 meter-history-trend、energy-usage-analysis：歷史、期間用量、基準期與計費表逐時用量。
async function verifyEnergyHistory(client, url, administrator) {
  const { send, status, ok, read, addEquipment, createUser, cleanup } =
    await energyContext(client, url, administrator);
  const slave = startSlave();
  await once(slave.server, 'listening');
  const virtualId = crypto.randomUUID();
  let connection;
  let moduleId;
  try {
    connection = await addConnection(client, slave.server.address().port, 500);
    const module = await addModule(client, connection, 1, 'EH-IO', [0, 1, 2, 3], false);
    moduleId = module.id;
    const meterA = await addEquipment('EH 電表 A');
    const meterB = await addEquipment('EH 電表 B');
    const point = Object.fromEntries(['aPower', 'aEnergy', 'bPower', 'bEnergy'].map(key => [key, crypto.randomUUID()]));
    const input = (id, name, index) => ({ id, name, addressId: module.points[index],
      decode: { mode: 'registers', format: 'uint16' } });
    for (const [equipmentId, keys, offset] of [[meterA, ['aPower', 'aEnergy'], 0], [meterB, ['bPower', 'bEnergy'], 2]]) {
      await status(200, await send('PUT', `/api/equipment/${equipmentId}/points`, { revision: 0, runPointId: null,
        cardRows: [], points: [input(point[keys[0]], '功率', offset), input(point[keys[1]], '累計電量', offset + 1)] }));
      await ok(await send('PUT', `/api/meters/${equipmentId}`, { revision: 0, kind: 'electric',
        points: [{ pointId: point[keys[0]], item: 'power' }, { pointId: point[keys[1]], item: 'energy' }] }));
    }
    await ok(await send('PUT', `/api/virtual-meters/${virtualId}`,
      { revision: 0, name: 'EH 全部', memberIds: [meterA, meterB] }));

    // 停止採集後直接寫入已知的樣本
    const ids = Object.values(point);
    await client.query('UPDATE scada_points SET enabled = false WHERE id = ANY($1::uuid[])', [ids]);
    await sleep(1500);
    await client.query('DELETE FROM scada_point_samples WHERE point_id = ANY($1::uuid[])', [ids]);
    const now = Date.now();
    const base = Math.floor(now / hour) * hour;
    const at = (hours, minutes = 0) => new Date(base + hours * hour + minutes * 60_000);
    const add = (id, time, value) => client.query(
      'INSERT INTO scada_point_samples (point_id, sampled_at, value, quality) VALUES ($1, $2, $3, $4)',
      [id, time, value, value === null ? 'communicationLost' : 'good']);
    const yearAgo = time => { const date = new Date(time); date.setUTCFullYear(date.getUTCFullYear() - 1); return date; };
    for (const [id, samples] of [
      [point.aEnergy, [
        [yearAgo(at(-24)), 1], [yearAgo(at(-2)), 9], [at(-26), null], [at(-25), 40], [at(-25, 30), 47],
        [at(-4), null], [at(-3, 10), 100], [at(-3, 50), 110], [at(-2, 10), 125], [at(-2, 20), null],
        [at(-2, 30), 130], [at(-1, 10), 150], [at(-1, 20), 5], [at(-1, 30), 8]]],
      [point.bEnergy, [[at(-3, 5), 1000], [at(-3, 55), 1004]]],
      [point.aPower, [[at(-3, 10), 10], [at(-3, 40), 20], [at(-2, 10), 30], [at(-1, 30), 33]]],
      [point.bPower, [[at(-3, 15), 5], [at(-2, 15), null]]],
    ]) for (const [time, value] of samples) await add(id, time, value);

    const range = `from=${at(-4).toISOString()}&to=${at(0).toISOString()}&step=3600`;
    const values = history => Object.fromEntries(history.series.map(item =>
      [item.measure, item.points.map(entry => entry.value)]));
    const single = await read(`/api/meters/${meterA}/history?${range}&measure=power&measure=energy`);
    assert.deepEqual(values(single), { power: [null, 15, 30, 33], energy: [null, 10, 15, 23] });
    assert.deepEqual(single.series.map(item => item.unit), ['kW', 'kWh']);
    assert.equal(Date.parse(single.series[0].points[1].at), at(-3).getTime());
    // 虛擬電表逐點加總，離線成員不計入
    const summed = await read(`/api/virtual-meters/${virtualId}/history?${range}&measure=power&measure=energy`);
    assert.deepEqual(values(summed), { power: [null, 20, 30, 33], energy: [null, 14, 15, 23] });
    const preset = await read(`/api/meters/${meterA}/history?range=day&measure=power`);
    assert.deepEqual([preset.step, preset.series[0].points.length], [3600, 24]);
    assert.equal((await read(`/api/meters/${meterA}/history?range=week`)).series[0].points.length, 42);
    // 沒有綁定點位的項目整列為空
    assert.ok((await read(`/api/meters/${meterA}/history?range=day&measure=voltage`))
      .series[0].points.every(entry => entry.value === null));
    for (const query of ['', 'range=year', `${range}&measure=flow`, `from=${at(-4).toISOString()}&to=${at(0).toISOString()}`,
      `from=${at(0).toISOString()}&to=${at(-4).toISOString()}&step=3600`, `${range.replace('step=3600', 'step=1')}`,
      `from=${at(-24 * 30).toISOString()}&to=${at(0).toISOString()}&step=60`])
      await status(400, await send('GET', `/api/meters/${meterA}/history?${query}`));
    await status(400, await send('GET', `/api/virtual-meters/${virtualId}/history?range=day&measure=voltage`));
    await status(404, await send('GET', `/api/meters/${crypto.randomUUID()}/history?range=day`));

    // 期間用量、即時值與基準期
    const usage = await read('/api/meter-usages?kind=electric&range=day');
    const of = id => usage.items.find(item => item.id === id);
    const figures = ({ live, usage: current, previous, lastYear }) => [live, current, previous, lastYear];
    assert.deepEqual(figures(of(meterA)), [33, 48, 7, 8]);
    assert.deepEqual(figures(of(meterB)), [null, 4, null, null]);
    // 虛擬電表：有成員沒有去年資料時視為沒有去年資料
    assert.deepEqual(figures(of(virtualId)), [33, 52, 7, null]);
    assert.equal(usage.items[0].id, virtualId);
    const chosen = await read(`/api/meter-usages?kind=electric&range=month&id=${meterB}`);
    assert.deepEqual(chosen.items.map(item => item.id), [meterB]);
    await status(400, await send('GET', '/api/meter-usages?kind=electric&range=year'));
    await status(400, await send('GET', '/api/meter-usages?kind=gas&range=day'));

    // 計費表本月逐時用量
    await ok(await send('PUT', '/api/tariff-settings/electric',
      { revision: 0, billingId: virtualId, shownPlanIds: [] }));
    const billing = await read('/api/billing-usages/electric');
    assert.equal(billing.billingId, virtualId);
    const expected = new Map([[at(-3).getTime(), 14], [at(-2).getTime(), 15], [at(-1).getTime(), 23]]);
    for (const [time, value] of expected) {
      if (time < Date.parse(billing.from)) continue;
      assert.equal(billing.hours.find(entry => Date.parse(entry.at) === time)?.usage, value);
    }
    assert.equal(billing.hours.length, Math.floor((now - Date.parse(billing.from)) / hour) + 1);
    // 最高需量：每 15 分鐘的平均功率（虛擬電表為成員相加）中最高的一段
    if (at(-1, 30) >= new Date(billing.from))
      assert.deepEqual([billing.maxDemand.kw, Date.parse(billing.maxDemand.at)], [33, at(-1, 30).getTime()]);
    // 逐時的最高需量，供分時段判斷超約
    if (at(-1) >= new Date(billing.from))
      assert.equal(billing.hours.find(entry => Date.parse(entry.at) === at(-1).getTime())?.maxKw, 33);
    const water = await read('/api/billing-usages/water');
    assert.deepEqual([water.hours, water.maxDemand], [[], null]);

    // 權限
    const viewer = await createUser('eh-viewer', [{ id: 'energy', actions: ['view'] }]);
    const outsider = await createUser('eh-outsider', [{ id: 'lighting', actions: ['view'] }]);
    const paths = [`/api/meters/${meterA}/history?range=day`, `/api/virtual-meters/${virtualId}/history?range=day`,
      '/api/meter-usages?kind=electric&range=day', '/api/billing-usages/electric'];
    for (const path of paths) {
      await status(200, await send('GET', path, undefined, viewer));
      await status(403, await send('GET', path, undefined, outsider));
      await status(401, await send('GET', path, undefined, ''));
    }
    console.log('PASS: 能源歷史、用量、基準期與計費表逐時用量');
  } finally {
    await client.query('DELETE FROM scada_virtual_meters WHERE id = $1', [virtualId]).catch(() => {});
    await client.query('DELETE FROM scada_tariff_settings').catch(() => {});
    await cleanup();
    if (moduleId) await send('DELETE', `/api/acquisition/modules/${moduleId}`);
    if (connection) await send('DELETE', `/api/acquisition/connections/${connection}`);
    slave.server.close();
  }
}

export const scenario = {
  name: 'energy-history',
  order: 403,
  run: ({ client, url, administrator }) => verifyEnergyHistory(client, url, administrator),
};
