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
  const [placed, board] = [crypto.randomUUID(), crypto.randomUUID()];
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

    // 沒有所在頁面的群組警報：依子系統查看權；沒有放上點位總表，沒有跳轉網址
    await set(grouped, 1);
    const groupRaised = await next(operator, '通風群組警報', 'raised');
    assert.deepEqual([groupRaised.pageId, groupRaised.level, groupRaised.href, groupRaised.subsystemId],
      [null, null, null, subsystem]);
    console.log('PASS: alarm-events / group alarm without a page follows subsystem view permission');

    // OpenSpec add-alarm-jump-targets：點位設定、設備設定、所在頁面依序決定目標；頁面不再出現設備時視為未設定
    const hrefOf = async (alarm = again.id) =>
      (await (await api('/api/alarms?state=active')).json()).find(item => item.id === alarm).href;
    const aim = (table, key, target, kind, targetPage) => database.query(
      `UPDATE ${table} SET alarm_target_kind = $2, alarm_target_subsystem_id = $3, alarm_target_page_id = $4 WHERE ${key} = $1`,
      [target, kind, targetPage && subsystem, targetPage]);
    const pageHref = target => `/monitoring/subsystems/${subsystem}?page=${target}`;
    const locateHref = `/monitoring/alarm-location?point=${fault.pointId}&equipment=${equipment}`;
    for (const [id, kind] of [[placed, 'plan'], [board, 'board']]) {
      await database.query('INSERT INTO site_pages (id, name, sort_order, kind) VALUES ($1, $2, 0, $3)', [id, 'push-' + kind, kind]);
      await database.query('INSERT INTO site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', [subsystem, id]);
    }
    await aim('scada_equipment', 'id', equipment, 'locate', null);
    assert.equal(await hrefOf(), locateHref);
    await aim('scada_equipment_points', 'point_id', fault.pointId, 'page', placed);
    assert.equal(await hrefOf(), locateHref, '設備沒有出現在點位設定的頁面：改用設備的設定');
    await database.query('INSERT INTO scada_equipment_placements (equipment_id, subsystem_id, page_id) VALUES ($1, $2, $3)',
      [equipment, subsystem, placed]);
    assert.equal(await hrefOf(), pageHref(placed));
    await aim('scada_equipment', 'id', equipment, 'page', placed);
    await aim('scada_equipment_points', 'point_id', fault.pointId, 'locate', null);
    await acknowledge(again.id);
    assert.equal((await next(operator, '排風機故障', 'acknowledged')).href, locateHref, '推送使用相同的目標');
    await aim('scada_equipment_points', 'point_id', fault.pointId, null, null);
    assert.equal(await hrefOf(), pageHref(placed));
    await database.query('DELETE FROM scada_equipment_placements WHERE equipment_id = $1', [equipment]);
    assert.equal(await hrefOf(), pageHref(page), '取消放置後回到所在頁面');

    // 群組的目標是放置它的點位總表
    await database.query('INSERT INTO scada_alarm_groups (rule_id, position) VALUES ($1, 9999)', [group]);
    assert.equal(await hrefOf(groupRaised.id), null, '沒有放上總表不切換');
    await database.query('INSERT INTO scada_graphic_pages (subsystem_id, page_id, version, layout) VALUES ($1, $2, 1, $3)',
      [subsystem, board, JSON.stringify({ sections: [{ id: 's', title: '總表', items: [{ kind: 'group', id: group }] }] })]);
    assert.equal(await hrefOf(groupRaised.id), pageHref(board));
    console.log('PASS: alarm-events / alarms jump to the configured target of the point, equipment or group');

    // 撤權與登出後不再收到
    const leaving = await signIn('graphics-user', 'GraphicViewer2026!');
    const signedOut = await connect(leaving);
    assert.equal((await api('/api/sessions/current', leaving, 'DELETE')).status, 204);
    await saveRole([]);
    engineer.messages.length = 0;
    operator.messages.length = 0;
    signedOut.messages.length = 0;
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
    await database.query('DELETE FROM scada_alarm_groups WHERE rule_id = $1', [group]);
    await database.query('DELETE FROM scada_alarm_events WHERE rule_id = ANY($1)', [[rule, group]]);
    await database.query('DELETE FROM scada_alarm_sources WHERE rule_id = ANY($1)', [[rule, group]]);
    await database.query('DELETE FROM scada_alarm_rules WHERE id = ANY($1)', [[rule, group]]);
    await database.query('DELETE FROM scada_equipment_points WHERE equipment_id = $1', [equipment]);
    await database.query('DELETE FROM scada_equipment WHERE id = $1', [equipment]);
    await database.query('DELETE FROM scada_graphic_pages WHERE page_id = $1', [board]);
    await database.query('DELETE FROM site_subsystem_pages WHERE page_id = ANY($1)', [[page, placed, board]]);
    await database.query('DELETE FROM site_pages WHERE id = ANY($1)', [[page, placed, board]]);
    if (previous) await database.query('UPDATE site_subsystems SET enabled = $2 WHERE id = $1', [subsystem, previous.enabled]);
    else await database.query('DELETE FROM site_subsystems WHERE id = $1', [subsystem]);
  }
}

/**
 * 規格「圖控頁面授權」：直接連結、API、即時訂閱及警報跳轉採相同的授權結果。
 * 只能查看空調的操作員，在清單、歷史、CSV、單筆、規則與確認上都看不到消防警報。
 */
export async function verifyAlarmAccess(database, url, administrator) {
  const api = (path, cookie = administrator, method = 'GET', body) => fetch(url + path, {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = async (path, cookie) => {
    const response = await api(path, cookie);
    assert.equal(response.status, 200, path);
    return response.json();
  };
  const { rows: previous } = await database.query(
    "SELECT id, enabled FROM site_subsystems WHERE id IN ('hvac', 'fire')");
  for (const id of ['hvac', 'fire']) {
    await database.query(
      `INSERT INTO site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0)
       ON CONFLICT (id) DO UPDATE SET enabled = true`, [id]);
  }
  const page = crypto.randomUUID();
  await database.query('INSERT INTO site_pages (id, name, sort_order) VALUES ($1, $2, 0)', [page, 'access-page']);
  await database.query('INSERT INTO site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', ['hvac', page]);
  const equipment = crypto.randomUUID();
  assert.equal((await api('/api/equipment', administrator, 'POST',
    { id: equipment, name: 'AHU-access', subsystemId: 'hvac', pageId: page })).status, 201);
  const { rows: [device] } = await database.query(`
    INSERT INTO scada_devices (category_code, name, protocol)
    VALUES ('ventilation', 'Simulated access panel', 'simulation') RETURNING id`);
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
  // 空調警報有所在頁面（依頁面判斷），消防警報沒有設備（依規則分類判斷）
  const cooling = await source('access-hvac');
  const smoke = await source('access-fire');
  await database.query(
    `INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
     VALUES ($1, $2, 0, '', '', '')`, [cooling.pointId, equipment]);
  const set = async (target, value) => assert.equal(
    (await api('/api/simulator/' + target.address, administrator, 'PUT', { value })).status, 204);
  const createRule = async (name, category, member, pagePath) => {
    const response = await api('/api/alarm-rules', administrator, 'POST',
      { name, priority: 1, category, pagePath, sources: [member] });
    assert.equal(response.status, 201);
    return (await response.json()).id;
  };
  await set(cooling, 0);
  await set(smoke, 0);
  const hvacRule = await createRule('權限空調警報', 'hvac', cooling, '/events/access-gate');
  const fireRule = await createRule('權限消防警報', 'fire', smoke);
  const raised = async rule => {
    for (let attempt = 0; ; attempt++) {
      const found = (await json('/api/alarms?state=active')).find(item => item.ruleId === rule);
      if (found) return found;
      assert.ok(attempt < 100, '警報沒有發生');
      await delay(100);
    }
  };
  const builtIn = (await json('/api/roles')).find(item => item.id === 'operator');
  const restore = () => api('/api/roles/operator', administrator, 'PUT', roleBody(builtIn.name, builtIn));
  try {
    await set(cooling, 1);
    const hvac = await raised(hvacRule);
    await set(smoke, 1);
    const fire = await raised(fireRule);
    assert.equal((await api('/api/roles/operator', administrator, 'PUT', roleBody(builtIn.name,
      { subsystems: [{ id: 'hvac', actions: ['view', 'controlStart'] }] }))).status, 200);
    const account = { username: 'alarm-hvac', password: 'AlarmHvacOnly2026!' };
    assert.equal((await api('/api/accounts', administrator, 'POST', { ...account, role: 'operator' })).status, 201);
    const login = await api('/api/sessions', '', 'POST', account);
    assert.equal(login.status, 204);
    const operator = login.headers.get('set-cookie').split(';')[0];

    for (const query of ['?state=active', '?state=all', '?state=all&limit=1']) {
      const list = await json('/api/alarms' + query, operator);
      assert.ok(list.length > 0, query);
      assert.ok(list.every(item => (item.subsystemId ?? item.category) === 'hvac'), query + ' 只含可查看的子系統');
    }
    assert.equal((await json('/api/alarms?state=all&limit=1', operator))[0].id, hvac.id, '先過濾再分頁');
    assert.deepEqual(await json('/api/alarms?state=all&subsystem=fire', operator), []);
    for (const state of ['active', 'all']) {
      const exported = await api('/api/alarms?format=csv&state=' + state, operator);
      assert.equal(exported.status, 200);
      const csv = await exported.text();
      assert.ok(csv.includes('權限空調警報'), state);
      assert.ok(!csv.includes('權限消防警報'), state + ' 匯出不含無權的警報');
      const local = new Date(hvac.raisedAt).toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' });
      assert.ok(csv.includes(local), '匯出的時間為案場時間 ' + local);
    }
    assert.equal((await api('/api/alarms/' + hvac.id, operator)).status, 200);
    assert.equal((await api('/api/alarms/' + fire.id, operator)).status, 404);
    assert.equal((await api('/api/alarm-rules/' + hvacRule, operator)).status, 200);
    assert.equal((await api('/api/alarm-rules/' + fireRule, operator)).status, 404);
    assert.equal((await api('/api/alarms/' + fire.id + '/acknowledgement', operator, 'PUT')).status, 404);
    const { rows: [untouched] } = await database.query(
      'SELECT acknowledged_at, acknowledged_by FROM scada_alarm_events WHERE id = $1', [fire.id]);
    assert.deepEqual(untouched, { acknowledged_at: null, acknowledged_by: null }, '無權確認不寫入');
    assert.equal((await api('/api/alarms/' + hvac.id + '/acknowledgement', operator, 'PUT')).status, 204);
    assert.equal((await api('/api/alarm-source-points', operator)).status, 403);

    const everything = (await json('/api/alarms?state=active')).map(item => item.id);
    assert.ok(everything.includes(hvac.id) && everything.includes(fire.id), '工程人員看得到全部');
    assert.equal((await api('/api/alarms/' + fire.id)).status, 200);
    assert.equal((await api('/api/alarm-rules/' + fireRule)).status, 200);
    assert.equal((await api('/api/alarm-source-points')).status, 200);
    console.log('PASS: alarm-access / list, export, detail, rule and acknowledgement follow subsystem view permission');

    // 規則移除後，沒有子系統快照的舊事件仍依事件保存的分類判斷查看權限
    const ids = [hvac.id, fire.id];
    await database.query('UPDATE scada_alarm_events SET subsystem_id = NULL WHERE id = ANY($1)', [ids]);
    await database.query('DELETE FROM scada_alarm_sources WHERE rule_id = ANY($1)', [[hvacRule, fireRule]]);
    await database.query('DELETE FROM scada_alarm_rules WHERE id = ANY($1)', [[hvacRule, fireRule]]);
    const remaining = await json('/api/alarms?state=all', operator);
    const own = remaining.find(item => item.id === hvac.id);
    assert.deepEqual([own?.name, own?.category, own?.pagePath], ['權限空調警報', 'hvac', '/events/access-gate']);
    assert.ok(!remaining.some(item => item.id === fire.id), '規則移除後仍看不到無權的警報');
    assert.equal((await api('/api/alarms/' + fire.id, operator)).status, 404);
    await database.query('DELETE FROM scada_alarm_events WHERE id = ANY($1)', [ids]);
    console.log('PASS: alarm-access / removed rules keep their history and view permission');
  } finally {
    assert.equal((await restore()).status, 200);
    const rules = [hvacRule, fireRule];
    await database.query('DELETE FROM scada_alarm_events WHERE rule_id = ANY($1)', [rules]);
    await database.query('DELETE FROM scada_alarm_sources WHERE rule_id = ANY($1)', [rules]);
    await database.query('DELETE FROM scada_alarm_rules WHERE id = ANY($1)', [rules]);
    await database.query('DELETE FROM scada_equipment_points WHERE equipment_id = $1', [equipment]);
    await database.query('DELETE FROM scada_equipment WHERE id = $1', [equipment]);
    await database.query('DELETE FROM site_subsystem_pages WHERE page_id = $1', [page]);
    await database.query('DELETE FROM site_pages WHERE id = $1', [page]);
    for (const id of ['hvac', 'fire']) {
      const row = previous.find(item => item.id === id);
      if (row) await database.query('UPDATE site_subsystems SET enabled = $2 WHERE id = $1', [id, row.enabled]);
      else await database.query('DELETE FROM site_subsystems WHERE id = $1', [id]);
    }
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'alarms',
  seconds: 30,
  needs: ['camera-viewer', 'role-access'],
  order: 300,
  run: async ({ url, administrator, client, camera, shared }) => {
    await verifyRealtimeNotification(url, administrator, 'AlarmsChanged',
    () => verifyAlarms(client, url, administrator, shared.cameraViewer, camera.takeOffline));
    await verifyAlarmEvents(client, url, administrator);
    await verifyAlarmAccess(client, url, administrator);
  },
};
