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
    const module = await addModule(client, connection, 1, 'EH-IO', [0, 1, 2, 3, 4, 5], false);
    moduleId = module.id;
    const meterA = await addEquipment('EH 電表 A');
    const meterB = await addEquipment('EH 電表 B');
    const point = Object.fromEntries(['aPower', 'aEnergy', 'bPower', 'bEnergy', 'aReactive', 'bReactive'].map(key => [key, crypto.randomUUID()]));
    const input = (id, name, index) => ({ id, name, addressId: module.points[index],
      decode: { mode: 'registers', format: 'uint16' } });
    for (const [equipmentId, keys, offset, reactive] of [[meterA, ['aPower', 'aEnergy', 'aReactive'], 0, 4],
      [meterB, ['bPower', 'bEnergy', 'bReactive'], 2, 5]]) {
      await status(200, await send('PUT', `/api/equipment/${equipmentId}/points`, { revision: 0, runPointId: null,
        cardRows: [], points: [input(point[keys[0]], '功率', offset), input(point[keys[1]], '累計電量', offset + 1),
          input(point[keys[2]], '虛功率', reactive)] }));
      await ok(await send('PUT', `/api/meters/${equipmentId}`, { revision: 0, kind: 'electric',
        points: [{ pointId: point[keys[0]], item: 'power' }, { pointId: point[keys[1]], item: 'energy' },
          { pointId: point[keys[2]], item: 'reactivePower' }] }));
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
    for (const [id, samples] of [
      [point.aEnergy, [
        ['2025-03-01T00:00+08:00', 100], ['2025-03-01T08:30+08:00', 110], ['2025-03-02T08:10+08:00', 130],
        ['2025-03-02T20:00+08:00', 135], [at(-26), null], [at(-25), 40], [at(-25, 30), 47],
        [at(-4), null], [at(-3, 10), 100], [at(-3, 50), 110], [at(-2, 10), 125], [at(-2, 20), null],
        [at(-2, 30), 130], [at(-1, 10), 150], [at(-1, 20), 5], [at(-1, 30), 8]]],
      [point.bEnergy, [['2025-03-02T09:00+08:00', 10], ['2025-03-02T09:30+08:00', 14], [at(-26), null], [at(-3, 5), 1000], [at(-3, 55), 1004]]],
      [point.aPower, [[at(-3, 10), 10], [at(-3, 40), 20], [at(-2, 10), 30], [at(-1, 30), 33]]],
      [point.bPower, [[at(-3, 15), 5], [at(-2, 15), null]]],
      [point.aReactive, [[at(-3, 10), 10], [at(-2, 10), 40]]],
      [point.bReactive, [[at(-3, 15), 5], [at(-2, 15), null]]],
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
    // 功率因數由總功率與總虛功率計算；有成員缺少虛功率的區間沒有資料
    const factor = await read(`/api/virtual-meters/${virtualId}/history?${range}&measure=reactivePower&measure=powerFactor`);
    assert.deepEqual(values(factor), { reactivePower: [null, 15, 40, null], powerFactor: [null, 0.8, 0.6, null] });
    assert.deepEqual(factor.series.map(item => item.unit), ['kvar', '']);
    // 顯示項目：未指定時四項都顯示
    const itemsOf = async () => (await read(`/api/virtual-meters/${virtualId}`)).items;
    assert.deepEqual(await itemsOf(), ['power', 'reactivePower', 'powerFactor', 'energy']);
    for (const [revision, items] of [[1, ['power', 'powerFactor']], [2, null]]) {
      await ok(await send('PUT', `/api/virtual-meters/${virtualId}`,
        { revision, name: 'EH 全部', memberIds: [meterA, meterB], items }));
      if (items) assert.deepEqual(await itemsOf(), items);
    }
    await status(400, await send('PUT', `/api/virtual-meters/${virtualId}`,
      { revision: 3, name: 'EH 全部', memberIds: [meterA], items: ['voltage'] }));
    const preset = await read(`/api/meters/${meterA}/history?range=day&measure=power`);
    // 趨勢視窗依儲存週期重讀：點位未自訂時為案場預設
    assert.equal(preset.refreshSec, (await read('/api/meter-sampling-defaults')).periodSec);
    await client.query('UPDATE scada_equipment_points SET history_period_sec = 10 WHERE point_id = $1', [point.aPower]);
    const historyPath = `/api/meters/${meterA}/history`;
    for (const [query, step, count] of [['range=day', 300, 288], ['range=day&step=10', 10, 8640],
      ['range=week', 3600, 168], ['range=month', 14400, 180]]) {
      const history = await read(`${historyPath}?${query}`);
      assert.deepEqual([history.refreshSec, history.step, history.series[0].points.length], [10, step, count]);
    }
    const fine = await read(`${historyPath}?range=day&step=300`);
    assert.equal(fine.series[0].points.find(entry => Date.parse(entry.at) === at(-3, 15).getTime()).value, null);
    await status(400, await send('GET', `${historyPath}?range=week&step=10`));
    await client.query('UPDATE scada_equipment_points SET history_period_sec = 900 WHERE point_id = $1', [point.aPower]);
    const fallback = await read(`${historyPath}?range=day&step=10`);
    assert.deepEqual([fallback.refreshSec, fallback.step], [900, 900]);
    const recentAt = new Date(Date.now() - 8 * 60_000);
    await add(point.aPower, recentAt, 42);
    const recent = await read(`${historyPath}?range=15m`);
    assert.deepEqual([recent.refreshSec, recent.step, ...values(recent).power], [900, 900, 42]);
    assert.equal(Date.parse(recent.to) - Date.parse(recent.from), 900_000);
    assert.equal(recent.series[0].points[0].at, recent.from);
    await client.query('DELETE FROM scada_point_samples WHERE point_id = $1 AND sampled_at = $2', [point.aPower, recentAt]);
    await client.query('UPDATE scada_equipment_points SET history_period_sec = 10 WHERE point_id = $1', [point.aPower]);
    for (const [range, span, step] of [['15m', 900, 10], ['1h', 3600, 60], ['6h', 21600, 300]]) {
      const history = await read(`${historyPath}?range=${range}`);
      assert.equal(Date.parse(history.to) - Date.parse(history.from), span * 1000);
      assert.equal(history.step, step);
    }
    // 沒有綁定點位的項目整列為空
    assert.ok((await read(`/api/meters/${meterA}/history?range=day&measure=voltage`))
      .series[0].points.every(entry => entry.value === null));
    for (const query of ['', 'range=year', `${range}&measure=flow`, `from=${at(-4).toISOString()}&to=${at(0).toISOString()}`,
      `from=${at(0).toISOString()}&to=${at(-4).toISOString()}&step=3600`, `${range.replace('step=3600', 'step=1')}`,
      `from=${at(-24 * 30).toISOString()}&to=${at(0).toISOString()}&step=60`])
      await status(400, await send('GET', `/api/meters/${meterA}/history?${query}`));
    await status(400, await send('GET', `/api/virtual-meters/${virtualId}/history?range=day&measure=voltage`));
    await status(404, await send('GET', `/api/meters/${crypto.randomUUID()}/history?range=day`));

    // 期間用量與即時值
    const usage = await read('/api/meter-usages?kind=electric&range=day');
    const of = id => usage.items.find(item => item.id === id);
    const figures = ({ live, usage: current }) => [live, current];
    assert.deepEqual(figures(of(meterA)), [33, 48]);
    assert.deepEqual(figures(of(meterB)), [null, 4]);
    assert.deepEqual(figures(of(virtualId)), [33, 52]);
    assert.equal(usage.items[0].id, virtualId);
    const chosen = await read(`/api/meter-usages?kind=electric&range=month&id=${meterB}`);
    assert.deepEqual(chosen.items.map(item => item.id), [meterB]);
    await status(400, await send('GET', '/api/meter-usages?kind=electric&range=year'));
    await status(400, await send('GET', '/api/meter-usages?kind=gas&range=day'));

    // 指定日期區間：合計、逐日與各時段平均，依案場當地日期
    const periodPath = '/api/meter-period-usages?kind=electric&from=2025-03-01&to=2025-03-03';
    const period = await read(periodPath);
    const figuresOf = id => { const { total, days, partial } = period.items.find(item => item.id === id); return [total, days, partial]; };
    assert.deepEqual(figuresOf(meterA), [35, [10, 25, null], false]);
    // 開始後才有讀值的表與含有它的虛擬電表標示為不完整
    assert.deepEqual(figuresOf(meterB), [4, [null, 4, null], true]);
    assert.deepEqual(figuresOf(virtualId), [39, [10, 29, null], true]);
    const { hours } = period.items.find(item => item.id === meterA);
    assert.deepEqual([hours.length, hours[8], hours[20], hours[0]], [24, 15, 5, null]);
    assert.deepEqual((await read(`${periodPath}&id=${meterB}`)).items.map(item => item.id), [meterB]);
    for (const query of ['kind=gas&from=2025-03-01&to=2025-03-03', 'kind=electric&from=2025-03-01',
      'kind=electric&from=2025-03-03&to=2025-03-01', 'kind=electric&from=2023-01-01&to=2025-03-01',
      'kind=electric&from=2025-03-01&to=2099-01-01'])
      await status(400, await send('GET', `/api/meter-period-usages?${query}`));

    // 報表的用電：各表、總表、最高需量與能源管理頁的同一期間相同
    await ok(await send('PUT', '/api/tariff-settings/electric', { revision: 0, billingId: virtualId, shownPlanIds: [] }));
    const electricOf = async path => (await read(path)).usage.find(item => item.kind === 'electric');
    const marchReport = await electricOf('/api/reports/month/2025-03-15?include=usage');
    assert.deepEqual([marchReport.total.id, marchReport.total.usage, marchReport.total.partial], [virtualId, 39, true]);
    assert.deepEqual([marchReport.details.length, marchReport.details.slice(0, 3)], [31, [10, 29, null]]);
    const wholeMonth = await read('/api/meter-period-usages?kind=electric&from=2025-03-01&to=2025-03-31');
    for (const id of [meterA, meterB])
      assert.equal(marchReport.meters.find(item => item.id === id).usage, wholeMonth.items.find(item => item.id === id).total);
    assert.equal(marchReport.meters.some(item => item.id === virtualId), false, '虛擬電表只作為總表');
    // 其他虛擬電表另外列出，總表不重複；水表沒有虛擬電表
    assert.deepEqual(marchReport.virtualMeters, []);
    const partId = crypto.randomUUID();
    await ok(await send('PUT', `/api/virtual-meters/${partId}`, { revision: 0, name: 'EH 空調', memberIds: [meterA] }));
    const parts = (await read('/api/reports/month/2025-03-15?include=usage')).usage;
    assert.deepEqual(parts.map(item => item.virtualMeters.map(({ id, usage }) => [id, usage])),
      [[[partId, wholeMonth.items.find(item => item.id === meterA).total]], []]);
    await status(204, await send('DELETE', `/api/virtual-meters/${partId}?revision=1`));
    const day = await electricOf('/api/reports/day/2025-03-02?include=usage');
    assert.deepEqual([day.total.usage, day.details.length, day.details[9]], [29, 24, 4]);
    const year = await electricOf('/api/reports/year/2025-03-02?include=usage');
    assert.deepEqual([year.details.length, year.details.slice(0, 4)], [12, [null, null, 39, null]]);
    const thisMonth = new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
    assert.deepEqual((await electricOf(`/api/reports/month/${thisMonth}?include=usage`)).total.peak,
      (await read('/api/billing-usages/electric')).maxDemand);
    await client.query("DELETE FROM scada_tariff_settings WHERE kind = 'electric'");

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
    // 指定月份：整月逐時
    const march = await read('/api/billing-usages/electric?month=2025-03');
    assert.deepEqual([march.hours.length, march.hours.reduce((sum, entry) => sum + (entry.usage ?? 0), 0), march.maxDemand],
      [744, 39, null]);
    // 改看其他表，不影響計費表設定
    const other = await read(`/api/billing-usages/electric?month=2025-03&meterId=${meterB}`);
    assert.deepEqual([other.billingId, other.hours.reduce((sum, entry) => sum + (entry.usage ?? 0), 0)], [meterB, 4]);
    assert.equal((await read('/api/billing-usages/electric')).billingId, virtualId);
    await status(404, await send('GET', `/api/billing-usages/electric?meterId=${crypto.randomUUID()}`));
    await status(404, await send('GET', `/api/billing-usages/water?meterId=${meterB}`));
    for (const month of ['2099-01', '2025-13'])
      await status(400, await send('GET', `/api/billing-usages/electric?month=${month}`));
    const water = await read('/api/billing-usages/water');
    assert.deepEqual([water.hours, water.maxDemand], [[], null]);

    // 權限
    const viewer = await createUser('eh-viewer', [{ id: 'energy', actions: ['view'] }]);
    const outsider = await createUser('eh-outsider', [{ id: 'lighting', actions: ['view'] }]);
    const paths = [`/api/meters/${meterA}/history?range=day`, `/api/virtual-meters/${virtualId}/history?range=day`,
      '/api/meter-usages?kind=electric&range=day', '/api/billing-usages/electric',
      '/api/meter-period-usages?kind=electric&from=2025-03-01&to=2025-03-03'];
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
    await slave.close();
  }
}

export const scenario = {
  name: 'energy-history',
  order: 403,
  run: ({ client, url, administrator }) => verifyEnergyHistory(client, url, administrator),
};
