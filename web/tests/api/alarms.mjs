import { verifyRealtimeNotification } from './realtime.mjs';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { openSocket } from './page-subscriptions.mjs';
import { roleBody } from './role-fixtures.mjs';

export async function verifyAlarms(client, url, administrator, cameraViewer, takeCameraOffline) {
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const send = (path, options = {}) => fetch(url + path, { headers, ...options });
  const { rows: [device] } = await client.query(`
    INSERT INTO scada_devices (category_code, name, protocol)
    VALUES ('fire', 'Simulated fire panel', 'simulation') RETURNING id
  `);
  const sources = [];
  for (const label of ['corridor', 'lobby', 'fault', 'individual']) {
    const address = crypto.randomUUID();
    const { rows: [point] } = await client.query(`
      WITH new_point AS (
        INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, true) RETURNING id
      )
      INSERT INTO scada_point_bindings (point_id, address)
      SELECT id, $3 FROM new_point RETURNING point_id
    `, [device.id, label, address]);
    sources.push({ address, pointId: point.point_id, activeValue: 1 });
  }
  const [corridor, lobby, fault, individual] = sources;

  async function set(source, value) {
    assert.equal((await send('/api/simulator/' + source.address, {
      method: 'PUT', body: JSON.stringify({ value }),
    })).status, 204);
  }

  async function rule(name, priority, members, pagePath = '/graphics/3f', icon) {
    const input = { name, priority, category: 'fire', pagePath, sources: members, icon };
    const response = await send('/api/alarm-rules', { method: 'POST', body: JSON.stringify(input) });
    assert.equal(response.status, 201);
    return (await response.json()).id;
  }

  async function waitFor(ruleId, predicate) {
    for (let attempt = 0; attempt < 90; attempt++) {
      const response = await send('/api/alarms?state=active');
      assert.equal(response.status, 200);
      const rows = (await response.json()).filter((entry) => entry.ruleId === ruleId);
      if (rows.length === 1 && predicate(rows[0])) return rows[0];
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.fail('Alarm did not reach the expected state.');
  }

  assert.equal((await fetch(url + '/api/alarms?state=active')).status, 401);
  assert.equal((await fetch(url + '/api/alarm-source-points')).status, 401);
  const catalog = await send('/api/alarm-source-points');
  assert.equal(catalog.status, 200);
  assert.ok((await catalog.json()).some((item) => item.pointId === corridor.pointId && item.deviceId === device.id));
  for (const source of sources) await set(source, 0);
  const fire = await rule('3F 火警', 5, [corridor, lobby], '/events/demo', 'waterLevel');
  const equipmentFault = await rule('3F 消防設備故障', 3, [fault]);
  const standalone = await rule('單點警報', 2, [individual]);

  // 警報群組圖示：儲存後讀回、未設定時回傳空值、未知圖示拒絕
  async function read(ruleId, cookie = administrator) {
    const response = await send('/api/alarm-rules/' + ruleId, { headers: { Cookie: cookie } });
    assert.equal(response.status, 200);
    return response.json();
  }
  assert.deepEqual(await read(fire), {
    id: fire, name: '3F 火警', category: 'fire', priority: 5, pagePath: '/events/demo', icon: 'waterLevel',
  });
  assert.equal((await read(equipmentFault)).icon, null);
  assert.equal((await read(standalone, cameraViewer)).pagePath, null, '不可見的頁面路徑不回傳');
  const countRules = async () => (await client.query('SELECT count(*) FROM scada_alarm_rules')).rows[0].count;
  const ruleCount = await countRules();
  for (const icon of ['rocket', 'WaterLevel', '']) {
    const response = await send('/api/alarm-rules', { method: 'POST', body: JSON.stringify(
      { name: '未知圖示', priority: 1, category: 'fire', sources: [fault], icon }) });
    assert.equal(response.status, 400, '未知圖示應拒絕：' + icon);
  }
  assert.equal(await countRules(), ruleCount);
  assert.equal((await fetch(url + '/api/alarm-rules/' + fire)).status, 401);
  assert.equal((await send('/api/alarm-rules/' + crypto.randomUUID())).status, 404);

  await set(corridor, 1);
  const raised = await waitFor(fire, (item) => item.triggeredPointIds.includes(corridor.pointId));
  const eventApi = '/api/alarms/' + raised.id;
  assert.equal((await fetch(url + eventApi)).status, 401, '攝影機事件資料應受登入保護');
  const eventPage = await send(eventApi);
  assert.equal(eventPage.status, 200);
  const event = await eventPage.json();
  assert.equal(event.alarm.id, raised.id);
  assert.equal(event.playlistPath, '/api/cameras/demo/index.m3u8');
  const viewerEvent = await send(eventApi, { headers: { Cookie: cameraViewer } });
  assert.equal(viewerEvent.status, 200);
  const viewerDetails = await viewerEvent.json();
  assert.equal(viewerDetails.alarm.id, raised.id);
  assert.equal(viewerDetails.playlistPath, null);
  assert.equal((await fetch(url + '/events/' + raised.id)).status, 200);
  assert.equal((await send(event.playlistPath)).status, 200);
  takeCameraOffline();
  assert.equal((await send(event.playlistPath)).status, 503);
  assert.equal((await send(eventApi)).status, 200);
  await set(lobby, 1);
  const both = await waitFor(fire, (item) => item.triggeredPointIds.length === 2);
  assert.equal(both.id, raised.id);
  assert.equal(both.pagePath, '/events/demo');
  assert.deepEqual(both.triggeredSources.map((source) => source.pointName).sort(), ['corridor', 'lobby']);
  assert.ok(both.triggeredSources.every((source) => source.deviceId === device.id));

  await set(fault, 1);
  await set(individual, 1);
  await waitFor(equipmentFault, (item) => item.triggeredPointIds.includes(fault.pointId));
  const individualAlarm = await waitFor(standalone, (item) => item.triggeredPointIds.includes(individual.pointId));
  assert.equal(individualAlarm.pagePath, '/graphics/3f');
  const restricted = await fetch(url + '/api/alarms/' + individualAlarm.id, {
    headers: { Cookie: cameraViewer },
  });
  assert.equal(restricted.status, 200);
  assert.equal((await restricted.json()).alarm.pagePath, null);

  await set(lobby, null);
  await waitFor(fire, (item) => item.incomplete && !item.recoveredAt);
  await set(corridor, 0);
  let corridorRecovered = false;
  for (let attempt = 0; attempt < 90; attempt++) {
    const response = await send('/api/points/' + corridor.pointId + '/latest');
    assert.equal(response.status, 200);
    const reading = await response.json();
    if (reading.value === 0 && reading.quality === 'good') {
      corridorRecovered = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(corridorRecovered, true);
  await waitFor(fire, (item) => item.incomplete && !item.recoveredAt);
  await set(lobby, 0);
  const recovered = await waitFor(fire, (item) => !!item.recoveredAt);
  assert.equal(recovered.acknowledgedAt, null);
  const acknowledgement = '/api/alarms/' + recovered.id + '/acknowledgement';
  assert.equal((await send(acknowledgement, { method: 'PUT' })).status, 204);
  assert.equal((await send(acknowledgement, { method: 'PUT' })).status, 204, '重複確認仍為 204（冪等）');
  assert.equal((await send('/api/alarms/' + recovered.id + '/acknowledge', { method: 'POST' })).status, 404);
  assert.equal((await send('/api/alarms/live')).status, 404);
  assert.equal((await send('/api/alarms/history')).status, 404);
  assert.equal((await send('/api/alarms/' + recovered.id + '/event')).status, 404);
  // POST 到 GET 資源路徑時框架回 405，仍表示舊的建立路徑已不存在
  assert.ok([404, 405].includes((await send('/api/alarms/rules', { method: 'POST', body: '{}' })).status));
  assert.equal((await send('/api/alarms/points')).status, 404);
  assert.equal((await send('/api/alarms?state=bogus')).status, 400);
  assert.equal((await (await send(eventApi)).json()).alarm.acknowledgedBy, 'admin');

  const query = new URLSearchParams({
    category: 'fire', deviceId: device.id, pointId: corridor.pointId, priority: '5', from: raised.raisedAt,
  });
  const response = await send('/api/alarms?' + query);
  assert.equal(response.status, 200);
  const history = await response.json();
  assert.equal(history.length, 1);
  assert.equal(history[0].id, raised.id);
  assert.equal(history[0].acknowledgedBy, 'admin');
  assert.ok(Date.parse(history[0].acknowledgedAt) >= Date.parse(history[0].recoveredAt));
  assert.ok(Date.parse(history[0].recoveredAt) >= Date.parse(history[0].raisedAt));
  console.log('PASS: alarm-management / grouped and individual alarms, independent recovery and acknowledgement');
}

/**
 * 規格「警報事件推送」：發生、確認、復歸都推送 AlarmEvent，只給可查看該警報所在頁面的連線（與訂閱的畫面無關），
 * 撤權或登出的連線收不到；沒有所在頁面的群組警報依子系統查看權。
 */
export async function verifyAlarmEvents(database, url, administrator) {
  const api = (path, cookie = administrator, method = 'GET', body) => fetch(url + path, {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const subsystem = 'ventilation';
  const { rows: [previous] } = await database.query('SELECT enabled FROM site_subsystems WHERE id = $1', [subsystem]);
  await database.query(
    `INSERT INTO site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0)
     ON CONFLICT (id) DO UPDATE SET enabled = true`, [subsystem]);
  const page = crypto.randomUUID();
  await database.query('INSERT INTO site_pages (id, name, sort_order) VALUES ($1, $2, 0)', [page, 'push-page']);
  await database.query('INSERT INTO site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', [subsystem, page]);
  const equipment = crypto.randomUUID();
  assert.equal((await api('/api/equipment', administrator, 'POST',
    { id: equipment, name: 'EF-push', subsystemId: subsystem, pageId: page })).status, 201);
  const { rows: [device] } = await database.query(`
    INSERT INTO scada_devices (category_code, name, protocol)
    VALUES ('ventilation', 'Simulated push fan', 'simulation') RETURNING id`);
  const source = async label => {
    const address = crypto.randomUUID();
    const { rows: [row] } = await database.query(`
      WITH new_point AS (
        INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, true) RETURNING id
      )
      INSERT INTO scada_point_bindings (point_id, address)
      SELECT id, $3 FROM new_point RETURNING point_id`, [device.id, label, address]);
    return { address, pointId: row.point_id, activeValue: 1 };
  };
  const fault = await source('push-fault');
  const grouped = await source('push-grouped');
  await database.query(
    `INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
     VALUES ($1, $2, 0, '', '', '')`, [fault.pointId, equipment]);
  const set = async (target, value) => assert.equal(
    (await api('/api/simulator/' + target.address, administrator, 'PUT', { value })).status, 204);
  const createRule = async (name, member, pagePath) => {
    const response = await api('/api/alarm-rules', administrator, 'POST',
      { name, priority: 1, category: subsystem, pagePath, sources: [member] });
    assert.equal(response.status, 201);
    return (await response.json()).id;
  };
  await set(fault, 0);
  await set(grouped, 0);
  const rule = await createRule('排風機故障', fault, null);
  // 點位產生的規則才有等級
  await database.query('UPDATE scada_alarm_rules SET origin_point_id = $2 WHERE id = $1', [rule, fault.pointId]);
  const group = await createRule('通風群組警報', grouped, '/events/demo');

  const saveRole = async subsystems => assert.equal((await api('/api/roles/graphic-test', administrator, 'PUT',
    roleBody('Graphics test', { subsystems }))).status, 200);
  const view = [{ id: subsystem, actions: ['view'] }];
  await saveRole([{ id: 'hvac', actions: ['view'] }]);
  const signIn = async (username, password) => {
    const response = await api('/api/sessions', '', 'POST', { username, password });
    assert.equal(response.status, 204);
    return response.headers.get('set-cookie').split(';')[0];
  };
  const viewer = await signIn('graphics-user', 'GraphicViewer2026!');

  const of = (ruleEvent, change) => frame => frame.target === 'AlarmEvent'
    && frame.arguments[0].text === ruleEvent && frame.arguments[0].change === change;
  const next = async (client, text, change) => (await client.wait(of(text, change))).arguments[0];
  const silent = async client => {
    await delay(500);
    assert.deepEqual(client.messages.filter(frame => frame.target === 'AlarmEvent'), []);
  };
  const acknowledge = async id => assert.equal(
    (await api('/api/alarms/' + id + '/acknowledgement', administrator, 'PUT')).status, 204);
  const sockets = [];
  const connect = async cookie => {
    const client = await openSocket(url, cookie);
    sockets.push(client);
    return client;
  };
  try {
    const operator = await connect(viewer);
    const engineer = await connect(administrator);

    // 沒有查看權：收不到，仍收到舊版的有變動通知
    await set(fault, 1);
    const unseen = await next(engineer, '排風機故障', 'raised');
    await operator.wait(frame => frame.target === 'AlarmsChanged');
    await silent(operator);
    const { id, raisedAt, ...content } = unseen;
    assert.ok(id && Date.parse(raisedAt));
    assert.deepEqual(content, {
      change: 'raised', level: '重大', text: '排風機故障', subsystemId: subsystem, pageId: page,
      pageName: 'push-page', equipmentName: 'EF-push', href: `/monitoring/subsystems/${subsystem}?page=${page}`,
      acknowledgedBy: null, acknowledgedAt: null,
    });
    const listed = await (await api('/api/alarms?state=active')).json();
    assert.equal(listed.find(item => item.id === id).href, content.href, '清單與事件使用相同的跳轉目標');
    console.log('PASS: alarm-events / raised event carries the snapshot; no event without view permission');

    // 授權後，不論訂閱哪個畫面都收到確認與復歸
    await saveRole(view);
    await acknowledge(id);
    const acknowledged = await next(operator, '排風機故障', 'acknowledged');
    assert.equal(acknowledged.id, id);
    assert.equal(acknowledged.acknowledgedBy, 'admin');
    assert.ok(Date.parse(acknowledged.acknowledgedAt));
    assert.equal(acknowledged.href, content.href);
    await next(engineer, '排風機故障', 'acknowledged');
    await acknowledge(id);
    await silent(operator);
    await set(fault, 0);
    const recovered = await next(operator, '排風機故障', 'recovered');
    assert.equal(recovered.id, id);
    assert.equal(recovered.acknowledgedBy, 'admin');
    await next(engineer, '排風機故障', 'recovered');
    await set(fault, 1);
    const again = await next(operator, '排風機故障', 'raised');
    assert.notEqual(again.id, id);
    console.log('PASS: alarm-events / acknowledged and recovered events reach permitted connections once');

    // 沒有所在頁面的群組警報：依子系統查看權；尚無點位總表可作目標，沒有跳轉網址
    await set(grouped, 1);
    const groupRaised = await next(operator, '通風群組警報', 'raised');
    assert.deepEqual([groupRaised.pageId, groupRaised.level, groupRaised.href, groupRaised.subsystemId],
      [null, null, null, subsystem]);
    console.log('PASS: alarm-events / group alarm without a page follows subsystem view permission');

    // 撤權與登出後不再收到
    const leaving = await signIn('graphics-user', 'GraphicViewer2026!');
    const signedOut = await connect(leaving);
    assert.equal((await api('/api/sessions/current', leaving, 'DELETE')).status, 204);
    await saveRole([]);
    engineer.messages.length = 0;
    operator.messages.length = 0;
    signedOut.messages.length = 0;
    await acknowledge(again.id);
    await next(engineer, '排風機故障', 'acknowledged');
    await set(fault, 0);
    await next(engineer, '排風機故障', 'recovered');
    await set(grouped, 0);
    await next(engineer, '通風群組警報', 'recovered');
    await silent(operator);
    await silent(signedOut);
    console.log('PASS: alarm-events / revoked and signed-out connections receive nothing');
  } finally {
    for (const client of sockets) client.close();
    await saveRole(view);
    await database.query('DELETE FROM scada_alarm_events WHERE rule_id = ANY($1)', [[rule, group]]);
    await database.query('DELETE FROM scada_alarm_sources WHERE rule_id = ANY($1)', [[rule, group]]);
    await database.query('DELETE FROM scada_alarm_rules WHERE id = ANY($1)', [[rule, group]]);
    await database.query('DELETE FROM scada_equipment_points WHERE equipment_id = $1', [equipment]);
    await database.query('DELETE FROM scada_equipment WHERE id = $1', [equipment]);
    await database.query('DELETE FROM site_subsystem_pages WHERE page_id = $1', [page]);
    await database.query('DELETE FROM site_pages WHERE id = $1', [page]);
    if (previous) await database.query('UPDATE site_subsystems SET enabled = $2 WHERE id = $1', [subsystem, previous.enabled]);
    else await database.query('DELETE FROM site_subsystems WHERE id = $1', [subsystem]);
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'alarms',
  order: 300,
  run: async ({ url, administrator, client, camera, shared }) => {
    await verifyRealtimeNotification(url, administrator, 'AlarmsChanged',
    () => verifyAlarms(client, url, administrator, shared.cameraViewer, camera.takeOffline));
    await verifyAlarmEvents(client, url, administrator);
  },
};
