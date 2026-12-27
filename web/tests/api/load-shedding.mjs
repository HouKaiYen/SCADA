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

/** label 區分同一資料庫中先後建立的兩組設備。 */
async function setUp(client, url, administrator, label = 'LS') {
  const context = await energyContext(client, url, administrator);
  const { send, status, ok, read, addEquipment } = context;
  const slave = startSlave();
  await once(slave.server, 'listening');
  const connection = await addConnection(client, slave.server.address().port, 500);
  const power = await addModule(client, connection, 1, `${label}-METER`, [0], false);
  const meter = await addEquipment(`${label} 電表`);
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
    { revision: 0, name: `${label} 總表`, memberIds: [meter] }));

  const { rows: [io] } = await client.query(`
    WITH device AS (
      INSERT INTO scada_devices (category_code, name, protocol) VALUES ('communication-module', $2, 'modbus') RETURNING id
    ), settings AS (
      INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id) SELECT id, $1, 'tcp', 2 FROM device
    ) SELECT id FROM device`, [connection, `${label}-IO`]);
  // 四台空調各一個啟停點：第 2 台原本就停止，第 4 台寫入會失敗
  const loads = [];
  for (const [coil, running] of [[0, true], [1, false], [2, true], [3, true]]) {
    slave.coils.set(coil, running);
    const { rows: [address] } = await client.query(`
      WITH point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
      INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, 'coil', $3 FROM point RETURNING point_id`,
    [io.id, `LS coil ${coil}`, coil]);
    const equipment = await addEquipment(`${label} 空調 ${coil + 1}`);
    const point = crypto.randomUUID();
    await ok(await send('PUT', `/api/equipment/${equipment}/points`, {
      revision: 0, runPointId: null, cardRows: [],
      points: [{ id: point, name: '啟停', addressId: address.point_id, decode: { mode: 'direct' },
        writable: true, feedbackTimeoutMs: 3000 }],
    }));
    loads.push({ equipment, point, coil });
  }
  slave.failing.add(3);
  // 有兩個啟停點、分不出該用哪一個的設備
  const ambiguous = { equipment: await addEquipment(`${label} 雙啟停`), points: [], coils: [4, 5] };
  const choices = [];
  for (const coil of ambiguous.coils) {
    slave.coils.set(coil, true);
    const { rows: [address] } = await client.query(`
      WITH point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
      INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, 'coil', $3 FROM point RETURNING point_id`,
    [io.id, `LS coil ${coil}`, coil]);
    ambiguous.points.push(crypto.randomUUID());
    choices.push({ id: ambiguous.points.at(-1), name: `啟停 ${coil}`, addressId: address.point_id, decode: { mode: 'direct' },
      writable: true, feedbackTimeoutMs: 3000 });
  }
  await ok(await send('PUT', `/api/equipment/${ambiguous.equipment}/points`,
    { revision: 0, runPointId: null, cardRows: [], points: choices }));
  // 沒有任何點位的設備：找不到啟停點，只記錄
  const unswitched = await addEquipment(`${label} 空調 無啟停點`);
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
  /** 介面規定至少 60 秒；測試直接縮短資料庫中的延遲，避免久等。 */
  const shorten = (seconds = delaySec) =>
    client.query('UPDATE scada_demand_shedding_settings SET delay_sec = $1', [seconds]);
  const settings = async change => {
    const current = await read(`${root}/settings`);
    const response = await send('PUT', `${root}/settings`, {
      revision: current.revision, enabled: true, stageCount: 2, sourceId: virtualMeter, contractKw: 500,
      thresholdKw: 450, delaySec: 60, restoreBelowKw: 400, restoreDelaySec: delaySec, sampleIntervalSec: 1,
      stages: [
        { deviceIds: [loads[0].equipment, loads[1].equipment], estimatedKw: 30, alarmLevel: '提示', alarmText: 'LS 第一階段' },
        { deviceIds: [loads[2].equipment, loads[3].equipment, unswitched], estimatedKw: 40, alarmLevel: '一般', alarmText: 'LS 第二階段' },
      ],
      ...change,
    });
    if (response.status !== 200) return response.json();
    await shorten();
    return response.json();
  };
  /** 重新啟動後原登入不能再寫入，清理直接改資料庫；測試資料庫每次重建。 */
  const close = async () => {
    await client.query('DELETE FROM scada_demand_shedding_settings; DELETE FROM scada_demand_shedding_stages');
    await client.query('DELETE FROM scada_demand_shedding_active; DELETE FROM scada_demand_shedding_events');
    await client.query(`DELETE FROM scada_alarm_events WHERE alarm_text LIKE 'LS %'`);
    await client.query(`DELETE FROM scada_alarm_rules WHERE name LIKE 'LS %'`);
    await client.query('UPDATE scada_modbus_connections SET enabled = false WHERE id = $1', [connection]);
    await slave.close();
  };
  return { context, slave, connection, power, loads, ambiguous, demand, state, settled, writesTo, waitDemand, alarms, settings, shorten, close };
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
  assert.deepEqual((await read('/api/screens/overview/snapshot')).loadShedding, { demandKw: 440, stage: 1 },
    '監控總覽彙總帶目前需量與階段');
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

  // 改設定不下命令，狀態保留
  await settings({ restoreDelaySec: delaySec + 1 });
  assert.equal(slave.writes.length, writes);
  assert.deepEqual((await state()).stages.map(stage => stage.shedAt !== null), [true, true]);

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

/** 停用即結束卸載：設備維持停止、警報解除，重新啟用後不接續。 */
async function verifyDisabling(plant) {
  const { context: { send, ok, read }, slave, loads: [first], demand, state, writesTo, waitDemand, alarms } = plant;
  const toggle = async enabled => ok(await send('PATCH', `${root}/settings`,
    { revision: (await read(`${root}/settings`)).revision, enabled }));
  await plant.settings({});
  demand(470);
  await until(() => writesTo(first.coil).at(-1) === 0, '第 1 階段應卸載');
  demand(440);
  await waitDemand(440);
  await plant.settled();
  const writes = slave.writes.length;
  await toggle(false);
  await until(async () => (await state()).stages.every(stage => stage.shedAt === null), '停用後應結束卸載');
  const [ended] = (await state()).events;
  assert.deepEqual([ended.direction, ended.stage, ended.commands.map(command => command.result)],
    ['end', 1, ['skipped', 'skipped']]);
  assert.match(ended.commands[0].reason, /停用/);
  await until(async () => (await alarms()).every(alarm => alarm.recovered), '停用後應解除階段警報');
  demand(100);
  await plant.shorten(60);
  await toggle(true);
  await plant.shorten();
  await waitDemand(100);
  await sleep((delaySec + 2) * 1000);
  assert.equal(slave.writes.length, writes, '重新啟用後不自動啟動先前停下的設備');
  assert.equal(slave.coils.get(first.coil), false);
  await ok(await send('POST', `/api/points/${first.point}/commands`, { value: 1 }));
  console.log('PASS: energy-management / disabling load shedding ends shed stages without commands');
}

/** 啟停點分不出來時要指定；減少階段數後，多出的階段依條件復歸。 */
async function verifySwitchPointsAndFewerStages(plant) {
  const { context: { read }, slave, loads: [first, stopped], ambiguous, demand, state, settings, writesTo, waitDemand } = plant;
  const stage = (deviceIds, switchPoints) =>
    ({ deviceIds, switchPoints, estimatedKw: 30, alarmLevel: '一般', alarmText: 'LS 三階段' });
  const three = chosen => ({ stageCount: 3, stages: [stage([stopped.equipment]),
    stage([ambiguous.equipment], chosen), stage([first.equipment])] });
  const listed = await read(`${root}/load-switches?equipmentId=${ambiguous.equipment}&equipmentId=${first.equipment}`);
  assert.deepEqual(listed.map(item => [item.equipmentId, item.pointId, item.points.map(point => point.pointId).sort()]),
    [[ambiguous.equipment, null, [...ambiguous.points].sort()], [first.equipment, first.point, [first.point]]]);
  assert.ok((await settings(three())).errors['stages[1].switchPoints']);
  assert.ok((await settings(three([{ equipmentId: ambiguous.equipment, pointId: first.point }]))).errors['stages[1].switchPoints']);
  const chosen = [{ equipmentId: ambiguous.equipment, pointId: ambiguous.points[1] }];
  assert.deepEqual((await settings(three(chosen))).stages[1].switchPoints, chosen);

  demand(700);
  await until(async () => (await state()).stages.every(item => item.shedAt !== null), '三個階段都應卸載');
  await plant.settled();
  assert.deepEqual([writesTo(ambiguous.coils[0]), writesTo(ambiguous.coils[1])], [[], [0]], '只使用指定的啟停點');
  const writes = slave.writes.length;
  await settings({ stageCount: 2, stages: three(chosen).stages.slice(0, 2) });
  await sleep((delaySec + 2) * 1000);
  assert.equal(slave.writes.length, writes);
  assert.deepEqual((await state()).stages.map(item => item.shedAt !== null), [true, true, true]);
  demand(100);
  await waitDemand(100);
  await until(async () => (await state()).stages.length === 2, '第 3 階段復歸後應移除');
  await until(async () => (await state()).stages.every(item => item.shedAt === null), '其餘階段應復歸');
  await plant.settled();
  assert.equal(writesTo(first.coil).at(-1), 1);
  assert.deepEqual(writesTo(ambiguous.coils[1]), [0, 1]);
  console.log('PASS: energy-management / chosen switch points and removed stages restore by demand');
}

export const scenario = [{
  name: 'load-shedding-decisions',
  seconds: 45,
  order: 1090,
  run: async ({ url, administrator, client }) => {
    const plant = await setUp(client, url, administrator, 'LD');
    try {
      await verifyDisabling(plant);
      await verifySwitchPointsAndFewerStages(plant);
    } finally {
      await plant.close();
    }
  },
}, {
  name: 'load-shedding',
  seconds: 55,
  order: 1100,
  run: async ({ url, administrator, client, shared }) => {
    const plant = await setUp(client, url, administrator);
    shared.loadShedding = plant;
    await verifyShedding(client, url, administrator, plant);
    // 留下「第 1 階段已卸載」給重新啟動後的情境
    plant.demand(470);
    await until(() => plant.writesTo(plant.loads[0].coil).at(-1) === 0, '再次卸載第 1 階段');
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
      await until(() => slave.writes.length === writes + 1, '重新啟動後接著復歸');
      assert.equal(writesTo(loads[0].coil).at(-1), 1);
      await until(async () => (await alarms()).every(alarm => alarm.recovered), '復歸後解除警報');
      assert.deepEqual(await shedStages(), []);
      console.log('PASS: energy-management / load shedding resumes after a restart without repeating commands');
    } finally {
      await close();
    }
  },
}];
