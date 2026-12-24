import assert from 'node:assert/strict';

// 規格 data-integrity「圖控版面隨頁面使用範圍存在」：取消使用頁面只刪除該頁版面，設備、點位與其設定都不變。
export async function verifySiteLayouts(database, url, administrator) {
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const request = (path, method = 'GET', body) =>
    fetch(url + path, { headers, method, body: body && JSON.stringify(body) });
  const read = async (path) => {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    return response.json();
  };
  const save = async (change, removeLayouts) => {
    const configuration = await read('/api/site/configuration');
    const next = change({
      revision: configuration.revision,
      pages: configuration.pages,
      subsystems: configuration.subsystems,
    });
    return request('/api/site/configuration', 'PUT', { ...next, ...(removeLayouts && { removeLayouts }) });
  };
  const waterPages = (change) => (configuration) => ({
    ...configuration,
    subsystems: configuration.subsystems.map((item) =>
      item.id === 'water' ? { ...item, enabled: true, pageIds: change(item.pageIds) } : item),
  });

  const original = (await read('/api/site/configuration')).subsystems.find((item) => item.id === 'water');
  const [first, third, empty] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  const added = await save((configuration) => waterPages((ids) => [...ids, first, third, empty])({
    ...configuration,
    pages: [...configuration.pages, { id: first, name: '版面 1F' }, { id: third, name: '版面 3F' },
      { id: empty, name: '版面 5F' }],
  }));
  assert.equal(added.status, 200, await added.clone().text());

  const { rows: [device] } = await database.query(`
    INSERT INTO scada_devices (category_code, name, protocol) VALUES ('water', 'Layout fixture', 'simulation') RETURNING id`);
  const address = crypto.randomUUID();
  const { rows: [source] } = await database.query(`
    WITH point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, 'fault source', false) RETURNING id)
    INSERT INTO scada_point_bindings (point_id, address) SELECT id, $2 FROM point RETURNING point_id`,
  [device.id, address]);
  assert.equal((await request('/api/simulator/' + address, 'PUT', { value: 0 })).status, 204);
  const equipment = crypto.randomUUID();
  assert.equal((await request('/api/equipment', 'POST',
    { id: equipment, name: 'FP-01', subsystemId: 'water', pageId: first })).status, 201);
  const fault = crypto.randomUUID();
  const published = await request(`/api/equipment/${equipment}/points`, 'PUT', {
    revision: 0, runPointId: null, cardRows: [], points: [{
      id: fault, name: '故障', addressId: source.point_id, writable: false, decode: { mode: 'direct' },
      offText: '正常', onText: '故障',
      alarm: { enabled: true, condition: 'on', threshold: null, text: 'FP-01 故障', level: 3, armingSwitch: false },
    }],
  });
  assert.equal(published.status, 200, await published.clone().text());
  assert.equal((await request(`/api/reliability/equipment/${equipment}/binding`, 'PUT',
    { operatingPointId: fault, operatingValue: 0, faultPointId: fault, faultValue: 1 })).status, 200);
  const [schedule, interlock] = [crypto.randomUUID(), crypto.randomUUID()];
  await database.query(
    'INSERT INTO scada_managed_schedules ("Id", "Revision", "Enabled", "Draft", "Published") VALUES ($1, 1, FALSE, $2, $2)',
    [schedule, JSON.stringify({ targets: [{ pointId: fault, action: 'start' }] })]);
  await database.query(
    'INSERT INTO scada_equipment_interlock_rules ("Id", "Revision", "RunVersion", "Enabled", "Name", "DefinitionJson") VALUES ($1, 1, 1, FALSE, \'layout fixture\', $2)',
    [interlock, JSON.stringify({ MatchAll: true, Conditions: [{ PointId: fault }], Actions: [] })]);

  const layout = (page) => `/api/subsystem-graphics/water/pages/${page}`;
  const positions = [{ equipmentId: equipment, x: 10, y: 20 }, { equipmentId: 'point:' + fault, x: 30, y: 40 }];
  const light = { id: 'light-1', name: '走廊', switchId: fault, kind: 'point', x: 100, y: 200 };
  for (const page of [first, third]) {
    assert.equal((await request(layout(page), 'PUT', { version: 0, positions, lights: [light] })).status, 200);
  }
  // 設備、點位與其設定的全部資料列
  const settings = async () => {
    const snapshot = {};
    for (const table of ['scada_equipment', 'scada_equipment_points', 'scada_points', 'scada_point_bindings',
      'scada_point_decoding', 'scada_point_alarms', 'scada_alarm_rules', 'scada_alarm_sources',
      'scada_reliability_bindings', 'scada_managed_schedules', 'scada_equipment_interlock_rules']) {
      const { rows } = await database.query(`SELECT to_jsonb(row)::text AS value FROM ${table} AS row ORDER BY 1`);
      snapshot[table] = rows.map((row) => row.value);
    }
    return snapshot;
  };
  const before = await settings();
  const firstLayout = await read(layout(first));
  const thirdLayout = await read(layout(third));

  // 沒有版面的頁面直接取消，不需確認
  assert.equal((await save(waterPages((ids) => ids.filter((id) => id !== empty)))).status, 200);

  // 取消 3F：先列出會刪除版面的子系統與頁面，什麼都不變
  const without = (page) => waterPages((ids) => ids.filter((id) => id !== page));
  const revision = (await read('/api/site/configuration')).revision;
  const refused = await save(without(third));
  assert.equal(refused.status, 409);
  const problem = await refused.json();
  assert.equal(problem.code, 'layoutsInUse');
  assert.deepEqual(problem.layouts,
    [{ subsystemId: 'water', subsystemName: '給排水', pageId: third, pageName: '版面 3F' }]);
  assert.equal((await read('/api/site/configuration')).revision, revision);
  assert.deepEqual(await read(layout(third)), thirdLayout);

  // 仍有設備的頁面：確認刪除版面也不可略過
  const occupied = await save(without(first), true);
  assert.equal(occupied.status, 409);
  assert.equal((await occupied.json()).code, 'inUse');
  assert.deepEqual(await read(layout(first)), firstLayout);
  assert.deepEqual(await read(layout(third)), thirdLayout);
  assert.deepEqual(await settings(), before);

  // 確認後只有 3F 的版面消失
  const removed = await save(without(third), true);
  assert.equal(removed.status, 200, await removed.clone().text());
  assert.equal((await request(layout(third))).status, 404);
  const { rows: [left] } = await database.query(`
    SELECT (SELECT count(*) FROM scada_graphic_pages WHERE page_id = $1)::int AS pages,
      (SELECT count(*) FROM scada_graphic_equipment_markers WHERE page_id = $1)::int AS equipment,
      (SELECT count(*) FROM scada_graphic_point_markers WHERE page_id = $1)::int AS points`, [third]);
  assert.deepEqual(left, { pages: 0, equipment: 0, points: 0 });
  assert.deepEqual(await read(layout(first)), firstLayout);
  assert.deepEqual(await settings(), before);

  // 重新使用頁面：空白版面
  assert.equal((await save(waterPages((ids) => [...ids, third]))).status, 200);
  assert.deepEqual(await read(layout(third)), { version: 0, positions: [], lights: [] });

  // 頁面整個移除時同樣要確認
  assert.equal((await request(layout(third), 'PUT', { version: 0, positions, lights: [] })).status, 200);
  const dropPage = (page) => (configuration) => ({
    ...without(page)(configuration),
    pages: configuration.pages.filter((item) => item.id !== page),
  });
  assert.equal((await (await save(dropPage(third))).json()).code, 'layoutsInUse');
  assert.equal((await save(dropPage(third), true)).status, 200);
  assert.deepEqual(await settings(), before);
  assert.deepEqual(await read(layout(first)), firstLayout);

  // 收尾：刪除本情境的設備與頁面
  await database.query('DELETE FROM scada_managed_schedules WHERE "Id" = $1', [schedule]);
  await database.query('DELETE FROM scada_equipment_interlock_rules WHERE "Id" = $1', [interlock]);
  assert.equal((await request('/api/equipment/' + equipment, 'DELETE')).status, 204);
  const restored = await save((configuration) => ({
    ...configuration,
    pages: configuration.pages.filter((item) => item.id !== first && item.id !== empty),
    subsystems: configuration.subsystems.map((item) => (item.id === 'water' ? original : item)),
  }), true);
  assert.equal(restored.status, 200, await restored.clone().text());
  console.log('PASS: data-integrity / removing a page layout asks first and never changes equipment, points or their settings');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'site-layouts',
  order: 205,
  run: async ({ url, administrator, client }) => {
    await verifySiteLayouts(client, url, administrator);
  },
};
