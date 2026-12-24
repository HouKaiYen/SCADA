import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { roleBody } from './role-fixtures.mjs';

/** 子系統頁面的圖控版面與子系統標記設定：讀寫、驗證、版本衝突與授權。 */
export async function verifySubsystemGraphics(url, administrator, database) {
  const admin = { Cookie: administrator, 'Content-Type': 'application/json' };
  const request = (path, headers = admin, method = 'GET', body) =>
    fetch(url + path, { headers, method, body: body && JSON.stringify(body) });
  const subsystem = 'surveillance';
  const pageId = randomUUID();
  const created = await database.query(
    'INSERT INTO site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0) ON CONFLICT (id) DO NOTHING', [subsystem]);
  await database.query('INSERT INTO site_pages (id, name, sort_order) VALUES ($1, $2, 0)', [pageId, 'graphic-layout-fixture']);
  await database.query('INSERT INTO site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', [subsystem, pageId]);
  const base = `/api/subsystem-graphics/${subsystem}`;
  const layout = base + '/pages/' + pageId;
  const equipment = randomUUID();
  const point = { id: 'light-1', name: '走廊', switchId: randomUUID(), kind: 'point', x: 100, y: 200 };
  const area = {
    id: 'light-2', name: '大廳', switchId: point.switchId, kind: 'area',
    points: [{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 400 }],
    holes: [[{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 200 }]],
  };
  const body = (version, extra = {}) => ({ version, positions: [{ equipmentId: equipment, x: 25, y: 75 }], lights: [point, area], ...extra });
  const login = async (username, role) => {
    assert.equal((await request('/api/accounts', admin, 'POST', {
      username, password: 'GraphicLayout2026!', role,
    })).status, 201);
    const response = await request('/api/sessions', { 'Content-Type': 'application/json' }, 'POST', {
      username, password: 'GraphicLayout2026!',
    });
    assert.equal(response.status, 204);
    return { ...admin, Cookie: response.headers.get('set-cookie').split(';')[0] };
  };
  try {
    assert.equal((await request(layout, {})).status, 401);
    // 尚未儲存：空版面、版本 0；頁面不屬於該子系統為 404
    const empty = await (await request(layout)).json();
    assert.deepEqual(empty, { version: 0, positions: [], lights: [] });
    assert.equal((await request(`/api/subsystem-graphics/${subsystem}/pages/${randomUUID()}`)).status, 404);

    // 驗證：輪廓至少三點、座標範圍、燈具編號不可重複、不明種類
    const invalid = [
      body(0, { lights: [{ ...area, points: area.points.slice(0, 2) }] }),
      body(0, { positions: [{ equipmentId: equipment, x: 101, y: 5 }] }),
      body(0, { lights: [point, { ...point }] }),
      body(0, { lights: [{ ...point, x: 2000 }] }),
      body(0, { lights: [{ ...point, kind: 'line' }] }),
    ];
    for (const input of invalid) assert.equal((await request(layout, admin, 'PUT', input)).status, 400);

    assert.equal((await request(layout, admin, 'PUT', body(0))).status, 200);
    const saved = await (await request(layout)).json();
    assert.equal(saved.version, 1);
    assert.deepEqual(saved.positions, body(0).positions);
    assert.deepEqual(saved.lights.map(item => item.id), ['light-1', 'light-2']);
    assert.equal(saved.lights[1].holes[0].length, 3);
    assert.equal((await request(layout, admin, 'PUT', body(0))).status, 409);
    assert.equal((await request(layout, admin, 'PUT', body(1, { lights: [] }))).status, 200);
    assert.deepEqual((await (await request(layout)).json()).lights, []);

    // 子系統標記設定：預設值、版本衝突、範圍
    assert.deepEqual(await (await request(base + '/settings')).json(), { revision: 0, markerSize: 60, showLabels: false });
    assert.equal((await request(base + '/settings', admin, 'PUT', { revision: 0, markerSize: 10, showLabels: true })).status, 400);
    assert.equal((await request(base + '/settings', admin, 'PUT', { revision: 0, markerSize: 80, showLabels: true })).status, 200);
    assert.equal((await request(base + '/settings', admin, 'PUT', { revision: 0, markerSize: 90, showLabels: true })).status, 409);
    assert.deepEqual(await (await request(base + '/settings')).json(), { revision: 1, markerSize: 80, showLabels: true });
    assert.equal((await request('/api/subsystem-graphics/nowhere/settings')).status, 404);

    // 授權：有查看權限可讀不可寫；沒有該子系統的查看授權不可讀
    const viewer = await login('graphic-layout-viewer', 'viewer');
    assert.equal((await request(layout, viewer)).status, 200);
    assert.equal((await request(base + '/settings', viewer)).status, 200);
    assert.equal((await request(layout, viewer, 'PUT', body(2))).status, 403);
    assert.equal((await request(base + '/settings', viewer, 'PUT', { revision: 1, markerSize: 70, showLabels: false })).status, 403);
    assert.equal((await request('/api/roles/layout-none', admin, 'PUT', roleBody('無授權'))).status, 200);
    assert.equal((await request('/api/accounts/graphic-layout-viewer/role', admin, 'PUT', { roleId: 'layout-none' })).status, 200);
    assert.equal((await request(layout, viewer)).status, 403);
    assert.equal((await request(base + '/settings', viewer)).status, 403);
  } finally {
    await request('/api/accounts/graphic-layout-viewer/role', admin, 'PUT', { roleId: 'viewer' });
    await request('/api/roles/layout-none', admin, 'DELETE');
    await database.query('DELETE FROM scada_graphic_pages WHERE slug = $1', [`${subsystem}-${pageId}`]);
    await database.query('DELETE FROM site_subsystem_pages WHERE page_id = $1', [pageId]);
    await database.query('DELETE FROM site_pages WHERE id = $1', [pageId]);
    await database.query('DELETE FROM scada_graphic_settings WHERE subsystem_id = $1', [subsystem]);
    if (created.rowCount === 1) await database.query('DELETE FROM site_subsystems WHERE id = $1', [subsystem]);
  }
  console.log('PASS: subsystem-graphics / layout, lights and marker settings are validated, versioned and authorized');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'subsystem-graphics',
  order: 190,
  run: async ({ url, administrator, client }) => {
    await verifySubsystemGraphics(url, administrator, client);
  },
};
