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

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'realtime-screens',
  order: 320,
  run: async ({ url, administrator, client, shared }) => {
    await verifyRealtimeScreens(client, url, administrator, shared.demoPoint);
  },
};
