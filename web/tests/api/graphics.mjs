import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { demoPoint, roleBody } from './role-fixtures.mjs';

// 規格 point-board：總表內容的讀寫、驗證、版本衝突與授權（add-point-board-pages 2.3）。
export async function verifyPointBoard(url, administrator, database) {
  const admin = { Cookie: administrator, 'Content-Type': 'application/json' };
  const request = (path, headers = admin, method = 'GET', body) =>
    fetch(url + path, { headers, method, body: body && JSON.stringify(body) });
  const subsystem = 'safety';
  const [plan, board] = [randomUUID(), randomUUID()];
  const created = await database.query(
    'INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0) ON CONFLICT (id) DO NOTHING', [subsystem]);
  for (const [page, kind] of [[plan, 'plan'], [board, 'board']]) {
    await database.query('INSERT INTO scada_site_pages (id, name, sort_order, kind) VALUES ($1, $2, 0, $3)',
      [page, 'board-fixture-' + kind, kind]);
    await database.query('INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', [subsystem, page]);
  }
  const equipment = randomUUID();
  assert.equal((await request('/api/equipment', admin, 'POST',
    { id: equipment, name: '總表泵浦', subsystemId: subsystem, pageId: plan })).status, 201);
  const { rows: [device] } = await database.query(`
    INSERT INTO scada_devices (category_code, name, protocol) VALUES ('ventilation', 'Board fixture', 'simulation') RETURNING id`);
  const { rows: [point] } = await database.query(
    'INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id', [device.id, 'board']);
  await database.query(`INSERT INTO scada_equipment_points (equipment_id, point_id, display_order, off_text, on_text, unit)
    VALUES ($1, $2, 0, '', '', '')`, [equipment, point.id]);

  const layout = page => `/api/subsystem-graphics/${subsystem}/pages/${page}`;
  const path = layout(board) + '/board';
  const tile = (kind, id, extra = {}) => ({ kind, id, ...extra });
  const water = {
    id: 'water', title: '消防水', columns: 8, display: 'icon', layout: { x: 1, y: 1, w: 12, h: 6 },
    items: [tile('equipment', equipment, { at: { x: 1, y: 1, w: 4, h: 6 }, display: 'card' }), tile('point', point.id)],
  };
  const alarms = { id: 'alarms', title: '', items: [tile('group', 'group-4f')] };
  const body = (version, sections = [water, alarms]) => ({ version, sections });
  const read = async (headers = admin) => (await request(path, headers)).json();
  const login = async (username, role) => {
    assert.equal((await request('/api/accounts', admin, 'POST', { username, password: 'PointBoard2026!', role })).status, 201);
    const response = await request('/api/sessions', { 'Content-Type': 'application/json' }, 'POST',
      { username, password: 'PointBoard2026!' });
    assert.equal(response.status, 204);
    return { ...admin, Cookie: response.headers.get('set-cookie').split(';')[0] };
  };
  try {
    assert.equal((await request(path, {})).status, 401);
    assert.deepEqual(await read(), { version: 0, sections: [] });
    // 平面圖與總表各用各的端點
    assert.equal((await request(layout(plan) + '/board')).status, 404);
    assert.equal((await request(layout(plan) + '/board', admin, 'PUT', body(0))).status, 404);
    assert.equal((await request(layout(board))).status, 404);
    assert.equal((await request(layout(board), admin, 'PUT', { version: 0, positions: [], lights: [] })).status, 404);
    assert.equal((await request(layout(randomUUID()) + '/board')).status, 404);

    const invalid = {
      duplicateItem: [water, { ...alarms, items: [tile('point', point.id)] }],
      tileRange: [{ ...water, columns: 4, items: [tile('point', point.id, { at: { x: 4, y: 1, w: 2, h: 1 } })] }],
      tileOverlap: [{ ...water, items: [tile('point', point.id, { at: { x: 1, y: 1, w: 2, h: 1 } }),
        tile('equipment', equipment, { at: { x: 2, y: 1, w: 2, h: 1 } })] }],
      sectionOverlap: [water, { ...alarms, layout: { x: 12, y: 6, w: 2, h: 2 } }],
      columns: [{ ...water, columns: 25 }],
      display: [{ ...water, display: 'tile' }],
      missingReference: [{ ...alarms, items: [tile('point', randomUUID())] }],
    };
    for (const [code, sections] of Object.entries(invalid)) {
      const response = await request(path, admin, 'PUT', body(0, sections));
      assert.equal(response.status, 400, code);
      assert.deepEqual((await response.json()).details.map(item => item.code), [code]);
    }
    assert.equal((await request(path, admin, 'PUT', body(0, [{ ...alarms, items: [tile('equipment', randomUUID())] }]))).status, 400);
    assert.equal((await request(path, admin, 'PUT', { version: 0 })).status, 400);
    assert.deepEqual(await read(), { version: 0, sections: [] }, '拒絕後內容不變');

    const saved = await request(path, admin, 'PUT', body(0));
    assert.equal(saved.status, 200, await saved.clone().text());
    assert.deepEqual(await saved.json(), body(1));
    assert.deepEqual(await read(), body(1));
    assert.equal((await request(path, admin, 'PUT', body(0))).status, 409);

    const viewer = await login('point-board-viewer', 'viewer');
    assert.deepEqual(await read(viewer), body(1));
    assert.equal((await request(path, viewer, 'PUT', body(1))).status, 403);
    assert.equal((await request('/api/roles/board-none', admin, 'PUT', roleBody('無總表授權'))).status, 200);
    assert.equal((await request('/api/accounts/point-board-viewer/role', admin, 'PUT', { roleId: 'board-none' })).status, 200);
    assert.equal((await request(path, viewer)).status, 403);

    // 刪除的點位與設備不阻擋，讀取時略過
    await database.query('DELETE FROM scada_points WHERE id = $1', [point.id]);
    assert.deepEqual((await read()).sections.map(section => section.items.map(item => item.id)), [[equipment], ['group-4f']]);
    assert.equal((await request('/api/equipment/' + equipment, admin, 'DELETE')).status, 204);
    assert.deepEqual((await read()).sections.map(section => section.items.map(item => item.id)), [[], ['group-4f']]);
    // 稽核在回應送出後才寫入，因此留到最後查
    assert.equal((await database.query(
      'SELECT count(*)::int AS count FROM scada_audit_events WHERE operation = \'graphics.layout-save\' AND status_code = 409')).rows[0].count > 0, true);
  } finally {
    await request('/api/accounts/point-board-viewer/role', admin, 'PUT', { roleId: 'viewer' });
    await request('/api/roles/board-none', admin, 'DELETE');
    await database.query('DELETE FROM scada_equipment WHERE id = $1', [equipment]);
    await database.query('DELETE FROM scada_points WHERE device_id = $1', [device.id]);
    await database.query('DELETE FROM scada_devices WHERE id = $1', [device.id]);
    await database.query('DELETE FROM scada_site_subsystem_pages WHERE page_id = ANY($1)', [[plan, board]]);
    await database.query('DELETE FROM scada_site_pages WHERE id = ANY($1)', [[plan, board]]);
    if (created.rowCount === 1) await database.query('DELETE FROM scada_site_subsystems WHERE id = $1', [subsystem]);
  }
  console.log('PASS: point-board / content is validated, versioned, authorized and skips removed items');
}

// 規格 data-integrity「舊圖控路徑」：自帶背景圖的獨立圖控已移除；讀值照樣更新。
export async function verifyGraphics(client, url, administrator) {
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  for (const [method, path] of [
    ['GET', ''], ['GET', '/demo-fan'], ['PUT', '/demo-fan'], ['GET', '/demo-fan/background'],
    ['GET', '/demo-fan/samples'], ['GET', '/demo-fan/backup'], ['GET', '/backup/bundle'],
  ]) {
    const response = await fetch(url + '/api/graphics' + path, { method, headers });
    assert.equal(response.status, 404, `${method} /api/graphics${path}`);
  }
  const point = await demoPoint(client);
  assert.equal((await fetch(url + '/api/simulator/' + point.address, {
    method: 'PUT', headers, body: JSON.stringify({ value: 34 }),
  })).status, 204);
  let latest;
  for (let attempt = 0; attempt < 70 && latest?.value !== 34; attempt++) {
    latest = await (await fetch(url + `/api/points/${point.id}/latest`, { headers })).json();
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(latest.value, 34);
  assert.equal(latest.quality, 'good');
  console.log('PASS: data-integrity / legacy graphic paths are gone and the latest sample still updates');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'graphics',
  needs: ['acquisition'],
  order: 100,
  run: async ({ url, administrator, client }) => {
    await verifyGraphics(client, url, administrator);
    await verifyPointBoard(url, administrator, client);
  },
};
