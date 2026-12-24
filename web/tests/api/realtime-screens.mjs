import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { openSocket } from './page-subscriptions.mjs';
import { roleBody } from './role-fixtures.mjs';

/**
 * 規格「畫面訂閱」：子系統頁面 page:{子系統}:{頁面} 只推送該頁設備且有權查看的點位變化、
 * 未授權訂閱被拒、切換畫面取代前一個訂閱、畫面內容變更時通知重新讀取快照。
 * 點位總表與能源電表頁的情境等 add-point-board-pages、能源表設備的後端完成後補上。
 */
export async function verifyRealtimeScreens(database, url, administrator, { pointId }) {
  const api = (path, cookie = administrator, method = 'GET', body) => fetch(url + path, {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // 沿用舊版頁面訂閱情境的模擬點位（該情境結束時已清空 demo-fan 的圖面標記）
  const { rows: [{ address }] } = await database.query(
    'SELECT address FROM scada_point_bindings WHERE point_id = $1', [pointId]);
  const change = async value => {
    assert.equal((await api('/api/simulator/' + address, administrator, 'PUT', { value })).status, 204);
  };

  const subsystem = 'ventilation';
  const { rows: [previous] } = await database.query('SELECT enabled FROM site_subsystems WHERE id = $1', [subsystem]);
  await database.query(
    `INSERT INTO site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0)
     ON CONFLICT (id) DO UPDATE SET enabled = true`, [subsystem]);
  const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
  for (const page of [a, b]) {
    await database.query('INSERT INTO site_pages (id, name, sort_order) VALUES ($1, $2, 0)', [page, 'screen-' + page.slice(0, 8)]);
    await database.query('INSERT INTO site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', [subsystem, page]);
  }
  const equipment = crypto.randomUUID();
  assert.equal((await api('/api/equipment', administrator, 'POST',
    { id: equipment, name: 'EF-screen', subsystemId: subsystem, pageId: a })).status, 201);
  await database.query(
    `INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
     VALUES ($1, $2, 0, '', '', '')`, [pointId, equipment]);

  const saveRole = async subsystems => {
    assert.equal((await api('/api/roles/graphic-test', administrator, 'PUT',
      roleBody('Graphics test', { subsystems }))).status, 200);
  };
  await saveRole([{ id: subsystem, actions: ['view'] }]);
  const login = await api('/api/sessions', '', 'POST', { username: 'graphics-user', password: 'GraphicViewer2026!' });
  assert.equal(login.status, 204);
  const viewer = login.headers.get('set-cookie').split(';')[0];

  const screenA = `page:${subsystem}:${a}`;
  const screenB = `page:${subsystem}:${b}`;
  const update = 'ScreenPointSamplesChanged';
  const received = (client, value) => client.messages.some(frame => frame.target === update
    && frame.arguments[0].changes.some(item => item.value === value));
  const expect = async (client, screen, value) => {
    const frame = await client.wait(item => item.target === update
      && item.arguments[0].changes.some(sample => sample.value === value));
    assert.equal(frame.arguments[0].screen, screen);
    assert.deepEqual(frame.arguments[0].changes.map(sample => sample.pointId), [pointId]);
  };
  const sockets = [];
  const connect = async cookie => {
    const client = await openSocket(url, cookie);
    sockets.push(client);
    return client;
  };
  try {
    const operator = await connect(viewer);
    const engineer = await connect(administrator);
    const legacy = await connect(administrator);
    assert.ok((await operator.call('SubscribeScreen', 'page:hvac:' + a)).error, '頁面不屬於可查看的子系統');
    assert.ok((await operator.call('SubscribeScreen', 'page:' + subsystem + ':' + crypto.randomUUID())).error);
    assert.ok((await operator.call('SubscribeScreen', 'overview-unknown')).error);
    assert.equal((await operator.call('SubscribeScreen', screenA)).error, undefined);
    assert.equal((await engineer.call('SubscribeScreen', screenB)).error, undefined);

    await change(91);
    await expect(operator, screenA, 91);
    await legacy.wait(frame => frame.target === 'PointSamplesChanged');
    await delay(250);
    assert.equal(received(engineer, 91), false, '其他畫面的點位不推送');
    assert.equal(operator.messages.some(frame => frame.target === 'PointSamplesChanged'), false);
    console.log('PASS: realtime-screens / page screen pushes only its own points; unauthorized subscriptions denied');

    // 切換畫面：改訂 B 後不再收到 A
    assert.equal((await operator.call('SubscribeScreen', screenB)).error, undefined);
    await change(92);
    await legacy.wait(frame => frame.target === 'PointSamplesChanged' );
    await delay(250);
    assert.equal(received(operator, 92), false);
    assert.equal((await operator.call('SubscribeScreen', screenA)).error, undefined);
    await change(93);
    await expect(operator, screenA, 93);
    console.log('PASS: realtime-screens / switching screens replaces the previous subscription');

    // 畫面內容變更：設備搬到 B，兩個畫面都要重新讀取快照，之後讀值推送到 B
    operator.messages.length = 0;
    engineer.messages.length = 0;
    const current = await (await api('/api/equipment?subsystem=' + subsystem + '&page=' + a)).json();
    const item = current.find(row => row.id === equipment);
    assert.equal((await api('/api/equipment/' + equipment, administrator, 'PUT', {
      revision: item.revision, name: item.name, subsystemId: subsystem, pageId: b, icon: null,
      showBesidePlan: false, firePanel: false,
    })).status, 200);
    for (const [client, screen] of [[operator, screenA], [engineer, screenB]]) {
      const frame = await client.wait(entry => entry.target === 'ScreenSnapshotRequired');
      assert.deepEqual(frame.arguments, [{ screen }]);
    }
    await change(94);
    await expect(engineer, screenB, 94);
    await delay(250);
    assert.equal(received(operator, 94), false);
    console.log('PASS: realtime-screens / content change requests a snapshot and follows the new content');

    // 撤權：不再推送，重新訂閱被拒
    assert.equal((await operator.call('SubscribeScreen', screenB)).error, undefined);
    await saveRole([]);
    await change(95);
    await expect(engineer, screenB, 95);
    await delay(250);
    assert.equal(received(operator, 95), false);
    assert.ok((await operator.call('SubscribeScreen', screenB)).error);
    console.log('PASS: realtime-screens / revoked subsystem stops pushes and denies subscription');
  } finally {
    for (const client of sockets) client.close();
    await saveRole([{ id: subsystem, actions: ['view'] }]);
    await database.query('DELETE FROM scada_equipment_points WHERE equipment_id = $1', [equipment]);
    await database.query('DELETE FROM scada_equipment WHERE id = $1', [equipment]);
    await database.query('DELETE FROM site_subsystem_pages WHERE page_id = ANY($1)', [[a, b]]);
    await database.query('DELETE FROM site_pages WHERE id = ANY($1)', [[a, b]]);
    if (previous) await database.query('UPDATE site_subsystems SET enabled = $2 WHERE id = $1', [subsystem, previous.enabled]);
    else await database.query('DELETE FROM site_subsystems WHERE id = $1', [subsystem]);
  }
}

/**
 * 規格「監控總覽狀態彙總」：overview 畫面推送各子系統的未確認警報數與離線設備數，只含可查看的子系統，
 * 數字沒有改變時不推送。需量卸載的目前需量後端尚無來源，loadShedding 為 null。
 */
export async function verifyOverview(database, url, administrator) {
  const api = (path, cookie = administrator, method = 'GET', body) => fetch(url + path, {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const subsystems = ['ventilation', 'lighting'];
  const { rows: previous } = await database.query(
    'SELECT id, enabled FROM site_subsystems WHERE id = ANY($1)', [subsystems]);
  for (const id of subsystems) {
    await database.query(
      `INSERT INTO site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0)
       ON CONFLICT (id) DO UPDATE SET enabled = true`, [id]);
  }
  const page = crypto.randomUUID();
  await database.query('INSERT INTO site_pages (id, name, sort_order) VALUES ($1, $2, 0)', [page, 'overview-page']);
  await database.query('INSERT INTO site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', ['lighting', page]);
  const equipment = crypto.randomUUID();
  assert.equal((await api('/api/equipment', administrator, 'POST',
    { id: equipment, name: 'LP-overview', subsystemId: 'lighting', pageId: page })).status, 201);
  const { rows: [device] } = await database.query(`
    INSERT INTO scada_devices (category_code, name, protocol)
    VALUES ('lighting', 'Simulated overview panel', 'simulation') RETURNING id`);
  const address = crypto.randomUUID();
  const { rows: [point] } = await database.query(`
    WITH new_point AS (
      INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, 'overview-fault', true) RETURNING id
    )
    INSERT INTO scada_point_bindings (point_id, address)
    SELECT id, $2 FROM new_point RETURNING point_id`, [device.id, address]);
  await database.query(
    `INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
     VALUES ($1, $2, 0, '', '', '')`, [point.point_id, equipment]);
  const set = async value => assert.equal(
    (await api('/api/simulator/' + address, administrator, 'PUT', { value })).status, 204);
  await set(0);
  const created = await api('/api/alarm-rules', administrator, 'POST', { name: '總覽照明故障', priority: 1,
    category: 'lighting', sources: [{ pointId: point.point_id, address, activeValue: 1 }] });
  assert.equal(created.status, 201);
  const rule = (await created.json()).id;

  const saveRole = async ids => assert.equal((await api('/api/roles/graphic-test', administrator, 'PUT',
    roleBody('Graphics test', { subsystems: ids.map(id => ({ id, actions: ['view'] })) }))).status, 200);
  await saveRole(['lighting']);
  const login = await api('/api/sessions', '', 'POST', { username: 'graphics-user', password: 'GraphicViewer2026!' });
  assert.equal(login.status, 204);
  const viewer = login.headers.get('set-cookie').split(';')[0];
  // 第一筆讀值要先正常，基準值才不會把尚未寫入模擬值的瞬間算成離線
  for (let attempt = 0; ; attempt++) {
    const latest = await api('/api/points/' + point.point_id + '/latest');
    if (latest.status === 200 && (await latest.json()).quality === 'good') break;
    assert.ok(attempt < 100, '總覽測試點位沒有讀值');
    await delay(100);
  }
  const snapshot = async cookie => {
    const response = await api('/api/screens/overview/snapshot', cookie);
    assert.equal(response.status, 200);
    return response.json();
  };
  const of = (summary, id) => summary.subsystems.find(item => item.id === id);
  const sockets = [];
  const connect = async cookie => {
    const client = await openSocket(url, cookie);
    sockets.push(client);
    return client;
  };
  const next = async (client, predicate) =>
    (await client.wait(frame => frame.target === 'OverviewChanged' && predicate(frame.arguments[0]))).arguments[0];
  try {
    assert.equal((await fetch(url + '/api/screens/overview/snapshot')).status, 401);
    const baseline = await snapshot(viewer);
    assert.equal(baseline.loadShedding, null);
    assert.deepEqual(baseline.subsystems.map(item => item.id), ['lighting'], '只含可查看的子系統');
    const { unacknowledged, activeAlarms, offlineEquipment, state } = of(baseline, 'lighting');
    const everything = await snapshot(administrator);
    assert.ok(of(everything, 'ventilation'));
    const others = summary => summary.subsystems.filter(item => item.id !== 'lighting');

    const operator = await connect(viewer);
    const engineer = await connect(administrator);
    assert.equal((await operator.call('SubscribeScreen', 'overview')).error, undefined);
    assert.equal((await engineer.call('SubscribeScreen', 'overview')).error, undefined);
    assert.deepEqual(await next(operator, () => true), baseline, '訂閱後先送目前的彙總');
    await next(engineer, () => true);

    // 通訊中斷：只有照明的離線設備數增加
    await set(null);
    const offline = await next(operator, item => of(item, 'lighting').offlineEquipment === offlineEquipment + 1);
    assert.deepEqual(offline.subsystems.map(item => item.id), ['lighting']);
    assert.equal(of(offline, 'lighting').state, 'abnormal');
    const offlineEverything = await next(engineer,
      item => of(item, 'lighting').offlineEquipment === offlineEquipment + 1);
    assert.deepEqual(others(offlineEverything), others(everything), '其他子系統不變');
    console.log('PASS: realtime-screens / overview counts offline equipment in viewable subsystems only');

    await set(1);
    await next(operator, item => of(item, 'lighting').unacknowledged === unacknowledged + 1
      && of(item, 'lighting').offlineEquipment === offlineEquipment);
    const active = await (await api('/api/alarms?state=active')).json();
    const alarm = active.find(item => item.ruleId === rule);
    // wait 也會比對已收到的訊息，先清掉舊訊息才能確定讀到確認之後的彙總
    operator.messages.length = 0;
    assert.equal((await api('/api/alarms/' + alarm.id + '/acknowledgement', administrator, 'PUT')).status, 204);
    const acknowledged = await next(operator, item => of(item, 'lighting').unacknowledged === unacknowledged);
    assert.equal(of(acknowledged, 'lighting').activeAlarms, activeAlarms + 1);
    assert.equal(of(acknowledged, 'lighting').state, 'abnormal', '已確認但尚未恢復仍為異常');
    console.log('PASS: realtime-screens / overview follows unacknowledged alarm count');

    operator.messages.length = 0;
    await set(0);
    const recovered = await next(operator, item => of(item, 'lighting').activeAlarms === activeAlarms);
    assert.equal(of(recovered, 'lighting').state, state);
    console.log('PASS: realtime-screens / acknowledged but unrecovered alarm keeps subsystem abnormal');

    await delay(1500);
    operator.messages.length = 0;
    await delay(2500);
    assert.deepEqual(operator.messages.filter(frame => frame.target === 'OverviewChanged'), [], '沒有變化不推送');

    await saveRole([]);
    assert.deepEqual((await next(operator, () => true)).subsystems, []);
    assert.deepEqual((await snapshot(viewer)).subsystems, []);
    console.log('PASS: realtime-screens / overview is silent when unchanged and drops revoked subsystems');
  } finally {
    for (const client of sockets) client.close();
    await saveRole(['ventilation']);
    await database.query('DELETE FROM scada_alarm_events WHERE rule_id = $1', [rule]);
    await database.query('DELETE FROM scada_alarm_sources WHERE rule_id = $1', [rule]);
    await database.query('DELETE FROM scada_alarm_rules WHERE id = $1', [rule]);
    await database.query('DELETE FROM scada_equipment_points WHERE equipment_id = $1', [equipment]);
    await database.query('DELETE FROM scada_equipment WHERE id = $1', [equipment]);
    await database.query('DELETE FROM site_subsystem_pages WHERE page_id = $1', [page]);
    await database.query('DELETE FROM site_pages WHERE id = $1', [page]);
    for (const id of subsystems) {
      const row = previous.find(item => item.id === id);
      if (row) await database.query('UPDATE site_subsystems SET enabled = $2 WHERE id = $1', [id, row.enabled]);
      else await database.query('DELETE FROM site_subsystems WHERE id = $1', [id]);
    }
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'realtime-screens',
  order: 320,
  run: async ({ url, administrator, client, shared }) => {
    await verifyRealtimeScreens(client, url, administrator, shared.demoPoint);
    await verifyOverview(client, url, administrator);
  },
};
