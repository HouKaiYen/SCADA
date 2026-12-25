import assert from 'node:assert/strict';
import { once } from 'node:events';
import { startSlave } from './equipment-control-points.mjs';
import { addConnection, addModule } from './modbus-slave.mjs';
import { energyContext, sleep } from './energy-context.mjs';

// 規格 energy-management「實際卸載命令」「依相反順序復歸」與「卸載階段警報」：真的 Modbus 從站，依實際需量控制。
const root = '/api/energy/demand-shedding';
const delaySec = 3;

async function until(read, message, seconds = 40) {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    const value = await read();
    if (value) return value;
    assert.ok(Date.now() < deadline, message);
    await sleep(200);
  }
}

async function setUp(client, url, administrator) {
  const context = await energyContext(client, url, administrator);
  const { send, status, ok, read, addEquipment } = context;
  const slave = startSlave();
  await once(slave.server, 'listening');
  const connection = await addConnection(client, slave.server.address().port, 500);
  const power = await addModule(client, connection, 1, 'LS-METER', [0], false);
  const meter = await addEquipment('LS 電表');
  const powerPoint = crypto.randomUUID();
  await ok(await send('PUT', `/api/equipment/${meter}/points`, {
    revision: 0, runPointId: null, cardRows: [],
    points: [{ id: powerPoint, name: '功率', addressId: power.points[0], decode: { mode: 'registers', format: 'uint16' } }],
  }));
  await ok(await send('PUT', `/api/meters/${meter}`, {
    revision: 0, kind: 'electric', moduleId: power.id, items: ['power'],
    points: [{ pointId: powerPoint, item: 'power' }],
  }));
  const virtualMeter = crypto.randomUUID();
  await ok(await send('PUT', `/api/virtual-meters/${virtualMeter}`,
    { revision: 0, name: 'LS 總表', memberIds: [meter] }));

  const { rows: [io] } = await client.query(`
    WITH device AS (
      INSERT INTO scada_devices (category_code, name, protocol) VALUES ('communication-module', 'LS-IO', 'modbus') RETURNING id
    ), settings AS (
      INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id) SELECT id, $1, 'tcp', 2 FROM device
    ) SELECT id FROM device`, [connection]);
  // 四台空調各一個啟停點：第 2 台原本就停止，第 4 台寫入會失敗
  const loads = [];
  for (const [coil, running] of [[0, true], [1, false], [2, true], [3, true]]) {
    slave.coils.set(coil, running);
    const { rows: [address] } = await client.query(`
      WITH point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
      INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, 'coil', $3 FROM point RETURNING point_id`,
    [io.id, `LS coil ${coil}`, coil]);
    const equipment = await addEquipment(`LS 空調 ${coil + 1}`);
    const point = crypto.randomUUID();
    await ok(await send('PUT', `/api/equipment/${equipment}/points`, {
      revision: 0, runPointId: null, cardRows: [],
      points: [{ id: point, name: '啟停', addressId: address.point_id, decode: { mode: 'direct' },
        writable: true, feedbackTimeoutMs: 3000 }],
    }));
    loads.push({ equipment, point, coil });
  }
  slave.failing.add(3);
  // 沒有任何點位的設備：找不到啟停點，只記錄
  const unswitched = await addEquipment('LS 空調 無啟停點');
  await status(200, await send('GET', `${root}/settings`));

  const demand = kilowatts => slave.registers.set(0, kilowatts);
  const state = () => read(`${root}/state`);
  /** 最近一次事件的命令都有結果後的狀態。 */
  const settled = () => until(async () => {
    const view = await state();
    return view.events[0]?.commands.every(command => command.result !== 'pending') && view;
  }, '命令應有結果');
  const writesTo = coil => slave.writes.filter(write => write.address === coil && write.function === 5).map(write => write.value);
  const waitDemand = expected => until(async () => (await state()).demandKw === expected, `需量應為 ${expected}`);
  const alarms = async () => (await client.query(`
    SELECT alarm_text AS text, level, recovered_at IS NOT NULL AS recovered FROM scada_alarm_events
    WHERE alarm_text LIKE 'LS %' ORDER BY raised_at, alarm_text`)).rows;
  const settings = async change => {
    const current = await read(`${root}/settings`);
    return ok(await send('PUT', `${root}/settings`, {
      revision: current.revision, enabled: true, stageCount: 2, sourceId: virtualMeter, contractKw: 500,
      thresholdKw: 450, delaySec, restoreBelowKw: 400, restoreDelaySec: delaySec,
      stages: [
        { deviceIds: [loads[0].equipment, loads[1].equipment], estimatedKw: 30, alarmLevel: '提示', alarmText: 'LS 第一階段' },
        { deviceIds: [loads[2].equipment, loads[3].equipment, unswitched], estimatedKw: 40, alarmLevel: '一般', alarmText: 'LS 第二階段' },
      ],
      ...change,
    }));
  };
  /** 重新啟動後原登入不能再寫入，清理直接改資料庫；測試資料庫每次重建。 */
  const close = async () => {
    await client.query('DELETE FROM scada_demand_shedding_settings; DELETE FROM scada_demand_shedding_stages');
    await client.query('DELETE FROM scada_demand_shedding_active; DELETE FROM scada_demand_shedding_events');
    await client.query(`DELETE FROM scada_alarm_events WHERE alarm_text LIKE 'LS %'`);
    await client.query(`DELETE FROM scada_alarm_rules WHERE name LIKE 'LS %'`);
    await client.query('UPDATE scada_modbus_connections SET enabled = false WHERE id = $1', [connection]);
    slave.server.close();
  };
  return { context, slave, connection, power, loads, demand, state, settled, writesTo, waitDemand, alarms, settings, close };
}

async function verifyShedding(client, url, administrator, plant) {
  const { context: { send, status, ok, read }, slave, power, loads, demand, state, settled, writesTo, waitDemand, alarms,
    settings } = plant;
  const [first, stopped, second, broken] = loads;

  // 儲存本身不下命令；需量未超過門檻也不動作
  demand(300);
  await settings({});
  await waitDemand(300);
  await sleep((delaySec + 1) * 1000);
  assert.deepEqual(slave.writes, []);

  // 超過門檻達延遲：卸載第 1 階段；回到門檻以下就停止
  demand(470);
  await until(() => writesTo(first.coil).length === 1, '第 1 階段應卸載');
  demand(440);
  assert.deepEqual(writesTo(first.coil), [0]);
  await waitDemand(440);
  await sleep((delaySec + 2) * 1000);
  assert.equal(slave.writes.length, 1, '本來就停止的設備不下命令，也不卸載第 2 階段');
  let view = await settled();
  assert.deepEqual(view.stages.map(stage => [stage.stage, stage.shedAt !== null]), [[1, true], [2, false]]);
  const shed = view.events[0];
  assert.deepEqual([shed.direction, shed.stage, shed.demandKw], ['shed', 1, 470]);
  assert.deepEqual(shed.commands.map(command => [command.equipmentId, command.result]),
    [[first.equipment, 'written'], [stopped.equipment, 'skipped']]);
  assert.equal(shed.commands[0].feedback, 'confirmed');
  assert.deepEqual(await alarms(), [{ text: 'LS 第一階段', level: '提示', recovered: false }]);
  assert.match(JSON.stringify(await read('/api/alarms')), /LS 第一階段/, '警報管理看得到階段警報');
  const log = await read('/api/operation-log?source=loadShedding');
  assert.match(JSON.stringify(log), /需量卸載第 1 階段/);

  // 第 2 階段：一台寫入失敗只送一次
  demand(520);
  await until(() => writesTo(second.coil).length === 1 && slave.refused.length >= 1, '第 2 階段應卸載');
  demand(440);
  await waitDemand(440);
  await sleep((delaySec + 2) * 1000);
  assert.equal(slave.refused.length, 1, '寫入失敗不重送');
  view = await settled();
  assert.deepEqual(view.events[0].commands.map(command => command.result), ['written', 'failed', 'failed']);
  assert.ok(view.events[0].commands[1].reason);
  assert.match(view.events[0].commands[2].reason, /啟停點/);
  assert.deepEqual((await alarms()).map(alarm => [alarm.text, alarm.level, alarm.recovered]),
    [['LS 第一階段', '提示', false], ['LS 第二階段', '一般', false]]);

  // 需量讀不到：不卸載也不復歸，階段維持
  const writes = slave.writes.length;
  await client.query('UPDATE scada_modbus_devices SET enabled = false WHERE device_id = $1', [power.id]);
  await until(async () => (await state()).demandKw === null, '停用模組後需量讀不到');
  demand(100);
  await sleep((delaySec + 3) * 1000);
  assert.equal(slave.writes.length, writes);
  assert.deepEqual((await state()).stages.map(stage => stage.shedAt !== null), [true, true]);

  // 停用與改設定不下命令，狀態保留
  await settings({ enabled: false });
  await settings({ enabled: false, delaySec: delaySec + 1 });
  assert.equal(slave.writes.length, writes);

  // 第 2 階段的設備被人操作過：復歸時維持現狀並記錄原因；依相反順序復歸
  await ok(await send('POST', `/api/points/${second.point}/commands`, { value: 0 }));
  const afterManual = slave.writes.length;
  await client.query('UPDATE scada_modbus_devices SET enabled = true WHERE device_id = $1', [power.id]);
  await settings({});
  await until(async () => (await state()).stages.every(stage => stage.shedAt === null), '需量降低後應全部復歸');
  await until(() => writesTo(first.coil).length === 2, '第 1 階段應復歸');
  assert.deepEqual(writesTo(first.coil), [0, 1]);
  assert.equal(slave.writes.length, afterManual + 1, '只恢復由本功能停止且未被改動的設備');
  assert.equal(slave.refused.length, 1);
  view = await settled();
  const [restoreFirst, restoreSecond] = view.events;
  assert.deepEqual([[restoreSecond.direction, restoreSecond.stage], [restoreFirst.direction, restoreFirst.stage]],
    [['restore', 2], ['restore', 1]]);
  assert.ok(new Date(restoreFirst.at) - new Date(restoreSecond.at) >= delaySec * 1000);
  assert.deepEqual(restoreSecond.commands.map(command => command.result), ['skipped', 'skipped', 'skipped']);
  assert.match(restoreSecond.commands[0].reason, /改動/);
  assert.deepEqual(restoreFirst.commands.map(command => command.result), ['written', 'skipped']);
  assert.deepEqual((await alarms()).map(alarm => alarm.recovered), [true, true]);
  await status(401, await send('GET', `${root}/state`, undefined, ''));
  assert.equal(broken.coil, 3);
  console.log('PASS: energy-management / load shedding controls devices by actual demand, with stage alarms');
}

export const scenario = [{
  name: 'load-shedding',
  order: 1100,
  run: async ({ url, administrator, client, shared }) => {
    const plant = await setUp(client, url, administrator);
    shared.loadShedding = plant;
    await verifyShedding(client, url, administrator, plant);
    // 留下「第 1 階段已卸載」給重新啟動後的情境
    plant.demand(470);
    await until(() => plant.writesTo(plant.loads[0].coil).length === 3, '再次卸載第 1 階段');
    plant.demand(440);
    await plant.waitDemand(440);
  },
}, {
  name: 'load-shedding-after-restart',
  phase: 'afterRestart',
  order: 1100,
  // 第二次重新啟動後原登入失效，以從站寫入紀錄與資料庫驗收
  run: async ({ shared, client }) => {
    const plant = shared.loadShedding;
    const { slave, loads, demand, writesTo, alarms, close } = plant;
    const shedStages = async () => (await client.query('SELECT stage FROM scada_demand_shedding_active ORDER BY stage'))
      .rows.map(row => row.stage);
    try {
      const writes = slave.writes.length;
      await sleep((delaySec + 8) * 1000);
      assert.equal(slave.writes.length, writes, '重新啟動後不重複下命令');
      assert.deepEqual(await shedStages(), [1]);
      assert.equal((await alarms()).filter(alarm => !alarm.recovered).length, 1);
      demand(100);
      await until(() => writesTo(loads[0].coil).length === 4, '重新啟動後接著復歸');
      assert.equal(writesTo(loads[0].coil).at(-1), 1);
      await until(async () => (await alarms()).every(alarm => alarm.recovered), '復歸後解除警報');
      assert.deepEqual(await shedStages(), []);
      console.log('PASS: energy-management / load shedding resumes after a restart without repeating commands');
    } finally {
      await close();
    }
  },
}];
