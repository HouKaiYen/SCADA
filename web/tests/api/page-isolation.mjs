import assert from 'node:assert/strict';
import { createSubsystemGraphic, roleBody, unthrottled } from './role-fixtures.mjs';

// OpenSpec scada-role-permissions / 圖控超出角色範圍、未登入直接開啟圖控：清單、背景素材與點位資料隨頁面授權。
export async function verifyPageIsolation(url, administrator, database) {
  const json = { 'Content-Type': 'application/json' };
  const request = (path, cookie, method = 'GET', body) => fetch(url + path, {
    method, headers: { ...json, ...(cookie ? { Cookie: cookie } : {}) }, body: body && JSON.stringify(body),
  });
  const read = async (path, cookie) => {
    const response = await request(path, cookie);
    assert.equal(response.status, 200, path);
    return response.json();
  };
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const upload = async () => {
    const form = new FormData();
    form.append('file', new Blob([png], { type: 'image/png' }), 'isolation.png');
    const response = await fetch(url + '/api/site/plans', { method: 'POST', headers: { Cookie: administrator }, body: form });
    assert.equal(response.status, 201, await response.clone().text());
    return (await response.json()).id;
  };

  // 排在免登入查看情境之後，先關閉開放範圍，匿名請求才一律視為未登入
  const open = await read('/api/site/public-view', administrator);
  assert.equal((await request('/api/site/public-view', administrator, 'PUT',
    { revision: open.revision, subsystems: [], networks: [], externalEntry: false })).status, 200);

  // 兩個子系統各有一頁、平面圖、設備與點位
  const areas = {};
  for (const subsystem of ['ventilation', 'power']) {
    const graphic = await createSubsystemGraphic(database, subsystem);
    const plan = await upload();
    await database.query('UPDATE site_pages SET plan_id = $1 WHERE id = $2', [plan, graphic.pageId]);
    const equipment = crypto.randomUUID();
    await database.query('INSERT INTO scada_equipment (id, name, subsystem_id, revision) VALUES ($1, $2, $3, 0)',
      [equipment, 'ISO ' + subsystem, subsystem]);
    const { rows: [point] } = await database.query(`
      WITH device AS (
        INSERT INTO scada_devices (category_code, name, protocol) VALUES ('ventilation', $1, 'simulation') RETURNING id
      )
      INSERT INTO scada_points (device_id, name, enabled) SELECT id, $1, false FROM device RETURNING id, device_id`,
    ['ISO ' + subsystem]);
    await database.query(`INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
      VALUES ($1, $2, 0, '', '', '')`, [point.id, equipment]);
    areas[subsystem] = { graphic, plan, equipment, point: point.id, device: point.device_id };
  }
  const { ventilation: own, power: other } = areas;
  const account = { username: 'isolation-user', password: 'IsolationViewer2026!' };
  const range = '?from=2026-01-01T00:00:00Z&to=2026-01-02T00:00:00Z';
  const paths = (area) => [
    `/api/points/${area.point}/latest`, `/api/points/${area.point}/history`, `/api/site/plans/${area.plan}`,
    area.graphic.layout, `/api/screens/${area.graphic.screen}/snapshot`,
  ];
  try {
    assert.equal((await request('/api/roles/isolation', administrator, 'PUT',
      roleBody('Isolation', { subsystems: [{ id: 'ventilation', actions: ['view'] }] }))).status, 200);
    assert.equal((await request('/api/accounts', administrator, 'POST', { ...account, role: 'isolation' })).status, 201);
    const login = await unthrottled(() => request('/api/sessions', undefined, 'POST', account));
    assert.equal(login.status, 204);
    const cookie = login.headers.get('set-cookie').split(';')[0];

    // 匿名一律拒絕
    for (const path of [...paths(own), '/api/equipment', '/api/site/configuration', `/api/energy/points/${own.point}/usage${range}`]) {
      assert.equal((await request(path)).status, 401, '匿名 ' + path);
    }

    const [ownLatest, ownHistory, ownPlan, ownLayout, ownSnapshot] = paths(own);
    for (const path of [ownHistory, ownPlan, ownLayout, ownSnapshot]) {
      assert.equal((await request(path, cookie)).status, 200, path);
    }
    assert.notEqual((await request(ownLatest, cookie)).status, 403);
    const [latest, history, plan, layout, snapshot] = paths(other);
    for (const path of [latest, history, layout, snapshot]) {
      assert.equal((await request(path, cookie)).status, 403, path);
    }
    assert.equal((await request(plan, cookie)).status, 404, plan);
    // 能源點位用量屬能源子系統
    assert.equal((await request(`/api/energy/points/${own.point}/usage${range}`, cookie)).status, 403);

    const names = (items) => items.map((item) => item.name).filter((name) => name.startsWith('ISO ')).sort();
    assert.deepEqual(names(await read('/api/equipment', cookie)), ['ISO ventilation']);
    assert.deepEqual(names(await read('/api/equipment?subsystem=power', cookie)), []);
    const site = await read('/api/site/configuration', cookie);
    assert.deepEqual(site.subsystems.map((item) => item.id), ['ventilation']);
    assert.ok(site.pages.some((page) => page.id === own.graphic.pageId));
    assert.ok(!site.pages.some((page) => page.id === other.graphic.pageId));
    assert.ok(!site.plans.some((item) => item.id === other.plan));

    // 工程人員不受限
    assert.deepEqual(names(await read('/api/equipment', administrator)), ['ISO power', 'ISO ventilation']);
    assert.equal((await request(plan, administrator)).status, 200);
    assert.equal((await request(history, administrator)).status, 200);

    // 撤權後，已登入工作階段的下一個請求即套用
    assert.equal((await request('/api/roles/isolation', administrator, 'PUT', roleBody('Isolation'))).status, 200);
    for (const path of [ownHistory, ownSnapshot, ownLayout]) {
      assert.equal((await request(path, cookie)).status, 403, path);
    }
    assert.equal((await request(ownPlan, cookie)).status, 404);
    assert.deepEqual(names(await read('/api/equipment', cookie)), []);
    assert.deepEqual((await read('/api/site/configuration', cookie)).subsystems, []);
    console.log('PASS: role-permissions / page list, background, point data and equipment isolation');
  } finally {
    await database.query('DELETE FROM scada_accounts WHERE username = $1', [account.username]);
    await request('/api/roles/isolation', administrator, 'DELETE');
    for (const area of Object.values(areas)) {
      await database.query('DELETE FROM scada_equipment_points WHERE point_id = $1', [area.point]);
      await database.query('DELETE FROM scada_equipment WHERE id = $1', [area.equipment]);
      await database.query('DELETE FROM scada_points WHERE id = $1', [area.point]);
      await database.query('DELETE FROM scada_devices WHERE id = $1', [area.device]);
      await area.graphic.remove();
      await database.query('DELETE FROM site_plans WHERE id = $1', [area.plan]);
    }
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'page-isolation',
  order: 9510, // 排在最後：登入次數每分鐘有限，避免占用其他情境
  run: async ({ url, administrator, client }) => {
    await verifyPageIsolation(url, administrator, client);
  },
};
