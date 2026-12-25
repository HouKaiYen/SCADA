import assert from 'node:assert/strict';
import { addConnection, startSlave, waitFor } from './modbus-slave.mjs';

const LEVELS = { critical: 1, normal: 3 };

/** 在連線下建立一個模組與指定區段的位址，回傳各位址的點位 ID。 */
async function addAddresses(client, connectionId, unit, name, addresses) {
  const { rows: [module] } = await client.query(`
    WITH device AS (
      INSERT INTO scada_devices (category_code, name, protocol) VALUES ('communication-module', $3, 'modbus') RETURNING id
    )
    INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id)
    SELECT id, $1, 'tcp', $2 FROM device RETURNING device_id AS id`, [connectionId, unit, name]);
  const ids = [];
  for (const [area, offset] of addresses) {
    const { rows: [point] } = await client.query(`
      WITH point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
      INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, $3, $4 FROM point RETURNING point_id`,
    [module.id, `${name} ${area} ${offset}`, area, offset]);
    ids.push(point.point_id);
  }
  return ids;
}

async function withSlave(run) {
  const state = { bits: new Map(), registers: new Map(), silent: false, writes: [] };
  const slave = await startSlave(
    (unit, address, code) => state.silent ? 'silent'
      : (code === 1 || code === 2 ? state.bits : state.registers).get(address) ?? 0,
    (write) => {
      state.writes.push(write);
      if (write.function === 6) state.registers.set(write.address, write.value);
    });
  try {
    await run(slave, state);
  } finally {
    await slave.close();
  }
}

function api(url, administrator) {
  const send = (method, path, body) => fetch(url + path, {
    method, headers: { Cookie: administrator, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  /** 取得子系統的第一個頁面；子系統尚未啟用時先啟用並配置一頁。 */
  const pageOf = async (subsystemId) => {
    const site = await (await send('GET', '/api/site/configuration')).json();
    const existing = site.subsystems.find((item) => item.id === subsystemId);
    if (existing?.enabled && existing.pageIds.length) return existing.pageIds[0];
    const pageId = crypto.randomUUID();
    const subsystem = { ...existing, id: subsystemId, enabled: true, pageIds: [pageId] };
    const saved = await send('PUT', '/api/site/configuration', {
      revision: site.revision,
      pages: [...site.pages, { id: pageId, name: 'B1-' + subsystemId }],
      subsystems: [...site.subsystems.filter((item) => item.id !== subsystemId && (item.enabled || item.pageIds.length)), subsystem],
    });
    assert.equal(saved.status, 200, await saved.clone().text());
    return pageId;
  };
  const createEquipment = async (name, subsystemId) => {
    const pageId = await pageOf(subsystemId);
    const id = crypto.randomUUID();
    const created = await send('POST', '/api/equipment', { id, name, subsystemId, pageId });
    assert.equal(created.status, 201, await created.clone().text());
    return { id, subsystemId, pageId, path: `/api/equipment/${id}` };
  };
  const publish = async (equipment, points, revision = 0) => {
    const response = await send('PUT', equipment.path + '/points', { revision, runPointId: null, cardRows: [], points });
    assert.equal(response.status, 200, await response.clone().text());
  };
  const events = async (equipment) =>
    (await send('GET', `/api/alarms?state=all&equipmentId=${equipment.id}`)).json();
  const eventWith = (equipment, predicate, description) =>
    waitFor(async () => (await events(equipment)).find(predicate), description, 150);
  return { send, createEquipment, publish, events, eventWith };
}

// OpenSpec add-equipment-point-mapping / ATS 雙點回授：發電機供電一般警報、無到位回授重大警報
async function verifyAtsAlarms(client, url, administrator) {
  const { send, createEquipment, publish, eventWith, events } = api(url, administrator);
  await withSlave(async (slave, state) => {
    const connection = await addConnection(client, slave.port);
    const [utility, generator] = await addAddresses(client, connection, 1, 'IO-ATS',
      [['discreteInput', 3], ['discreteInput', 4]]);
    state.bits.set(3, 1);
    const ats = await createEquipment('ATS-1', 'power');
    const point = crypto.randomUUID();
    await publish(ats, [{ id: point, name: 'ATS 回授', addressId: utility,
      decode: { mode: 'bitCombo', additionalAddressIds: [generator] },
      states: [{ code: 2, text: '台電供電' }, { code: 1, text: '發電機供電', level: LEVELS.normal },
        { code: 0, text: '無到位回授', level: LEVELS.critical }, { code: 3, text: '兩側皆有回授', level: LEVELS.critical }],
      // 多狀態點位沒有單一警報文字，依各組合產生
      alarm: { enabled: true, condition: 'code', text: '', level: LEVELS.normal } }]);

    const snapshot = async () => (await send('GET', `/api/screens/page:power:${ats.pageId}/snapshot`)).json();
    // 監控畫面沒有位元位址，需要位元數才能把代碼數值換成組合位元
    assert.equal((await snapshot()).equipment.find((item) => item.id === ats.id).points[0].decode.bitCount, 2);
    const current = async () => (await snapshot()).samples.find((item) => item.pointId === point);
    await waitFor(async () => (await current())?.value === 2, '台電供電的組合值');
    assert.deepEqual(await events(ats), [], '台電供電不警報');

    state.bits.set(3, 0);
    state.bits.set(4, 1);
    const backup = await eventWith(ats, (item) => item.stateText === '發電機供電' && item.recoveredAt === null,
      '發電機供電警報');
    assert.deepEqual([backup.level, backup.priority, backup.alarmText],
      ['一般', 3, `一般-${backup.pageName}-ATS-1-發電機供電`]);

    state.bits.set(4, 0);
    const lost = await eventWith(ats, (item) => item.stateText === '無到位回授' && item.recoveredAt === null,
      '無到位回授警報');
    assert.deepEqual([lost.level, lost.priority, lost.alarmText],
      ['重大', 1, `重大-${lost.pageName}-ATS-1-無到位回授`]);
    await eventWith(ats, (item) => item.id === backup.id && item.recoveredAt !== null, '發電機供電警報恢復');

    // 設備改名後，新發生的警報文字用新名稱
    state.bits.set(3, 1);
    await eventWith(ats, (item) => item.id === lost.id && item.recoveredAt !== null, '無到位回授警報恢復');
    const edit = await send('PUT', ats.path, { revision: 1, name: 'ATS-1A', subsystemId: 'power', pageId: ats.pageId });
    assert.equal(edit.status, 200, await edit.clone().text());
    state.bits.set(3, 0);
    const renamed = await eventWith(ats, (item) => item.stateText === '無到位回授' && item.id !== lost.id,
      '改名後的無到位回授警報');
    assert.equal(renamed.alarmText, `重大-${renamed.pageName}-ATS-1A-無到位回授`);
    assert.equal((await send('DELETE', ats.path)).status, 204);
  });
  console.log('PASS: equipment-alarm-control / ATS on generator raises a general alarm and no feedback a critical alarm');
}

// OpenSpec add-equipment-point-mapping / 消防迴路狀態（位元欄位代碼）：動作、通訊異常與模組通訊中斷
async function verifyFireCircuitAlarms(client, url, administrator) {
  const { send, createEquipment, publish, eventWith, events } = api(url, administrator);
  await withSlave(async (slave, state) => {
    const connection = await addConnection(client, slave.port);
    const [word] = await addAddresses(client, connection, 1, 'FIRE', [['inputRegister', 0]]);
    const panel = await createEquipment('消防受信總機 B', 'fire');
    await publish(panel, [{ id: crypto.randomUUID(), name: '迴路 1', addressId: word,
      decode: { mode: 'bitField', bit: 0, bitCount: 2 },
      states: [{ code: 0, text: '正常' }, { code: 1, text: '斷線', level: LEVELS.normal },
        { code: 2, text: '動作', level: LEVELS.critical }, { code: 3, text: '通訊異常', level: LEVELS.normal }],
      alarm: { enabled: true, condition: 'code', text: '', level: LEVELS.normal } }]);
    const active = (text) => (item) => item.stateText === text && item.recoveredAt === null;

    // 同一暫存器的其他迴路（位元 2 以上）不影響迴路 1
    state.registers.set(0, 0b1100 | 2);
    const fire = await eventWith(panel, active('動作'), '迴路動作警報');
    assert.deepEqual([fire.level, fire.alarmText], ['重大', `重大-${fire.pageName}-消防受信總機 B-動作`]);
    assert.equal((await events(panel)).length, 1, '值 2 只是動作，不會同時當成斷線');

    state.registers.set(0, 3);
    const fault = await eventWith(panel, active('通訊異常'), '迴路通訊異常警報');
    assert.deepEqual([fault.level, fault.alarmText], ['一般', `一般-${fault.pageName}-消防受信總機 B-通訊異常`]);
    await eventWith(panel, (item) => item.id === fire.id && item.recoveredAt !== null, '迴路動作警報恢復');

    // 主機通訊中斷：既有警報維持發生並標示資料不完整，恢復通訊且正常後才恢復
    state.silent = true;
    await eventWith(panel, (item) => item.id === fault.id && item.incomplete && item.recoveredAt === null,
      '通訊中斷時警報標示資料不完整');
    state.silent = false;
    state.registers.set(0, 0);
    await eventWith(panel, (item) => item.id === fault.id && item.recoveredAt !== null, '通訊恢復且正常後警報恢復');
    assert.equal((await send('DELETE', panel.path)).status, 204);
  });
  console.log('PASS: equipment-alarm-control / fire circuit bit field codes alarm and stay raised while communication is lost');
}

// OpenSpec add-equipment-point-mapping / 控制寫入編碼：uint16 ×0.1 的點位設 22.5，從站收到 225
async function verifyScaledWrite(client, url, administrator) {
  const { send, createEquipment, publish } = api(url, administrator);
  await withSlave(async (slave, state) => {
    const connection = await addConnection(client, slave.port);
    const [word] = await addAddresses(client, connection, 1, 'SCALE', [['holdingRegister', 0]]);
    state.registers.set(0, 200);
    const ahu = await createEquipment('控制倍率 AHU', 'hvac');
    const point = crypto.randomUUID();
    await publish(ahu, [{ id: point, name: '溫度設定', addressId: word,
      decode: { mode: 'registers', format: 'uint16', multiplier: 0.1 }, writable: true, feedbackTimeoutMs: 5000 }]);
    const response = await send('POST', `/api/points/${point}/commands`, { value: 22.5 });
    assert.equal(response.status, 200, await response.clone().text());
    const result = await response.json();
    assert.deepEqual([result.outcome, result.feedback], ['written', 'confirmed']);
    assert.deepEqual(state.writes, [{ unit: 1, function: 6, address: 0, value: 225 }]);
    assert.equal((await send('DELETE', ahu.path)).status, 204);
  });
  console.log('PASS: equipment-alarm-control / writing 22.5 to a uint16 x0.1 point sends 225 to the slave');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'equipment-alarm-control',
  seconds: 25,
  order: 245,
  run: async ({ url, administrator, client }) => {
    await verifyScaledWrite(client, url, administrator);
    await verifyAtsAlarms(client, url, administrator);
    await verifyFireCircuitAlarms(client, url, administrator);
  },
};
