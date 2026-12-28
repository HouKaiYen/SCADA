import assert from 'node:assert/strict';
import { energyContext } from './energy-context.mjs';
import { createHash } from 'node:crypto';
import { makePng } from './site-configuration.mjs';
import { readZip, writeZip } from './zip.mjs';
import { addConnection, addModule, waitFor } from './modbus-slave.mjs';

const versionsPath = '/api/config/versions';
const restorationsPath = '/api/config/restorations';

/** 不屬於工程設定的資料表：退回版本不會改變它們的內容，也不列入比對。 */
const runtimeTables = new Set([
  '__EFMigrationsHistory', 'scada_accounts', 'scada_alarm_events', 'scada_audit_events', 'scada_config_versions',
  'scada_demand_shedding_active', 'scada_demand_shedding_commands', 'scada_demand_shedding_events',
  'scada_equipment_control_audit', 'scada_equipment_schedule_runs',
  'scada_meter_comparison_subjects', 'scada_meter_comparisons', 'scada_offline_license', 'scada_point_arming',
  'scada_point_hours', 'scada_point_recordings', 'scada_point_samples', 'scada_settings_changes', 'scada_virtual_button_states',
  // 圖檔內容不會改變，版本只記錄用到哪幾張
  'scada_config_version_plans', 'scada_site_plans',
]);

/** 全部工程設定資料表的內容（不含修訂號），用來確認退回前後完全相同。 */
async function configuration(client) {
  const { rows } = await client.query(`SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`);
  const contents = {};
  for (const { name } of rows.filter(row => !runtimeTables.has(row.name))) {
    const result = await client.query(`SELECT to_jsonb(t) - 'revision' - 'version' AS row
      FROM "${name}" t ORDER BY 1`);
    contents[name] = result.rows.map(item => item.row);
  }
  return contents;
}

/** 外鍵與索引的定義；退回過程會暫時移除，完成或失敗後都必須與原本相同。 */
async function structure(client) {
  const { rows } = await client.query(`
    SELECT conrelid::regclass || ' ' || conname || ' ' || convalidated || ' ' || pg_get_constraintdef(oid) AS item
    FROM pg_constraint WHERE connamespace = 'public'::regnamespace
    UNION ALL SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1`);
  return rows.map(row => row.item);
}

/** 必須真的有內容才算驗證到「專案檔可還原」的資料表：圖控、照明、攝影機、能源卡片、總表、點位與警報跳轉。 */
const coveredTables = [
  'scada_site_pages', 'scada_graphic_equipment_markers', 'scada_graphic_settings', 'scada_equipment_placements',
  'scada_point_placements', 'scada_equipment_lighting', 'scada_cameras', 'scada_elevator_cameras',
  'scada_meter_card_orders', 'scada_meter_card_positions', 'scada_equipment', 'scada_equipment_points',
  'scada_equipment_card_cells', 'scada_equipment_alarm_cameras', 'scada_point_alarms', 'scada_point_decoding',
  'scada_modbus_connections', 'scada_modbus_devices', 'scada_modbus_points',
];

/** 在頁面放滿圖控、照明、攝影機、能源卡片、總表與警報跳轉設定；回傳移除方法。 */
async function fillLayouts(client, page, board, equipmentId, [first, second]) {
  const camera = crypto.randomUUID();
  const tables = [
    ['scada_site_subsystem_pages', { subsystem_id: 'energy', page_id: page }],
    ['scada_site_subsystem_pages', { subsystem_id: 'energy', page_id: board }],
    ['scada_graphic_pages', { subsystem_id: 'energy', page_id: page, version: 1, layout: '{}' }],
    ['scada_graphic_settings', { subsystem_id: 'energy', marker_size: 64, show_labels: true, revision: 1 }],
    ['scada_graphic_equipment_markers', { subsystem_id: 'energy', page_id: page, equipment_id: equipmentId, x: 12.5, y: 80 }],
    ['scada_equipment_placements', { equipment_id: equipmentId, subsystem_id: 'energy', page_id: page }],
    ['scada_point_placements', { point_id: first, subsystem_id: 'energy', page_id: board }],
    ['scada_equipment_lighting', { equipment_id: equipmentId, dimmer_mode: 'stepless', dimmer_point_id: second, dimmer_min: 0, dimmer_max: 1000 }],
    ['scada_cameras', { id: camera, page_id: page, number: 1, name: 'CV 大門', x: 30, y: 40, bearing: 90, field_of_view: 60, revision: 1,
      url: 'rtsp://192.0.2.10/gate', username: 'viewer', protected_password: 'cv-secret' }],
    ['scada_elevator_cameras', { equipment_id: equipmentId, revision: 1, url: 'rtsp://192.0.2.11/lift' }],
    ['scada_meter_card_orders', { kind: 'electric', revision: 1 }],
    ['scada_meter_card_positions', { equipment_id: equipmentId, kind: 'electric', position: 0 }],
    ['scada_equipment_card_cells', { equipment_id: equipmentId, row_index: 0, column_index: 0, point_id: second }],
    ['scada_equipment_alarm_cameras', { equipment_id: equipmentId, camera_id: camera, included: true }],
  ];
  const added = [];
  for (const [table, row] of tables) {
    const columns = Object.keys(row);
    const { rowCount } = await client.query(`INSERT INTO ${table} (${columns.join(', ')})
      VALUES (${columns.map((_, index) => `$${index + 1}`).join(', ')}) ON CONFLICT DO NOTHING`, Object.values(row));
    if (rowCount > 0) added.push([table, columns.slice(0, 2), row]);
  }
  await client.query(`UPDATE scada_equipment SET show_beside_plan = true, alarm_target_kind = 'page',
    alarm_target_subsystem_id = 'energy', alarm_target_page_id = $2 WHERE id = $1`, [equipmentId, page]);
  return async () => {
    await client.query(`UPDATE scada_equipment SET show_beside_plan = false, alarm_target_kind = NULL,
      alarm_target_subsystem_id = NULL, alarm_target_page_id = NULL WHERE id = $1`, [equipmentId]);
    for (const [table, keys, row] of added.toReversed()) {
      await client.query(`DELETE FROM ${table} WHERE ${keys.map((key, index) => `${key} = $${index + 1}`).join(' AND ')}`,
        keys.map(key => row[key]));
    }
  };
}

// OpenSpec add-config-versions / 儲存版本、退回版本、保留與相容性、權限。
async function verifyConfigVersions(client, url, administrator) {
  const { send, ok, status, read, addEquipment, removeEquipment, createUser, cleanup } =
    await energyContext(client, url, administrator);
  const created = [];
  const save = async (name, note) => {
    const version = await ok(await send('POST', versionsPath, { name, note }), 201);
    created.push(version.id);
    return version;
  };
  const restore = versionId => send('POST', restorationsPath, { versionId });
  const connections = [];
  const { rows: earlier } = await client.query('SELECT id FROM scada_config_versions');
  const importFile = (bytes, cookie = administrator) => {
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: 'application/zip' }), '案場.zip');
    return fetch(url + '/api/config/version-imports', { method: 'POST', headers: { Cookie: cookie }, body: form });
  };

  // 專案檔：版本連同平面圖匯出，換主機後匯入再退回
  async function verifyProjectFiles(equipmentId, points) {
    const operator = await createUser('project-viewer', [{ id: 'energy', actions: ['view'] }]);
    const site = await read('/api/site/configuration');
    const form = new FormData();
    const image = makePng(48, 24);
    form.append('file', new Blob([image], { type: 'image/png' }), 'CV 平面圖.png');
    const plan = await ok(await fetch(url + '/api/site/plans', { method: 'POST', headers: { Cookie: administrator }, body: form }), 201);
    const page = { id: crypto.randomUUID(), name: 'CV 專案頁', planId: plan.id };
    const board = { id: crypto.randomUUID(), name: 'CV 總表', planId: null, kind: 'board' };
    const input = pages => ({ pages, subsystems: site.subsystems
      .filter(item => item.enabled || item.pageIds.length > 0)
      .map(({ id, enabled, pageIds }) => ({ id, enabled, pageIds })) });
    const saveSite = async pages => ok(await send('PUT', '/api/site/configuration',
      { ...input(pages), revision: (await read('/api/site/configuration')).revision }));
    await saveSite([...site.pages, page, board]);
    const clearLayouts = await fillLayouts(client, page.id, board.id, equipmentId, points);
    const version = await save('含平面圖');
    const original = await configuration(client);
    // 攝影機密碼不隨版本保存，匯入後須重新輸入
    for (const camera of original.scada_cameras) camera.protected_password = null;
    assert.deepEqual(coveredTables.filter(name => original[name].length === 0), [], '這些資料表沒有內容，等於沒有驗證');

    await status(403, await send('GET', `${versionsPath}/${version.id}/file`, undefined, operator));
    await status(404, await send('GET', `${versionsPath}/${crypto.randomUUID()}/file`));
    const exported = await status(200, await send('GET', `${versionsPath}/${version.id}/file`));
    assert.equal(exported.headers.get('content-type'), 'application/zip');
    assert.match(decodeURIComponent(exported.headers.get('content-disposition')), /含平面圖.*\.zip/);
    const file = Buffer.from(await exported.arrayBuffer());
    const entries = readZip(file);
    const used = new Set([...site.pages, page].map(item => item.planId).filter(Boolean));
    assert.deepEqual([...entries.keys()].sort(), ['content.json', 'manifest.json', ...[...used].map(id => `plans/${id}`)].sort());
    assert.deepEqual(entries.get(`plans/${plan.id}`), image);
    assert.ok(!/protected_password|password_hash/.test(entries.get('content.json').toString()), '專案檔不可含密碼');

    assert.ok(!entries.get('content.json').toString().includes('cv-secret'), '專案檔不可含攝影機密碼');

    // 版本用到的圖檔不會被清掉
    await clearLayouts();
    await saveSite(site.pages);
    await client.query(`UPDATE scada_site_plans SET created_at = now() - interval '2 days' WHERE id = $1`, [plan.id]);
    await saveSite(site.pages);
    const stored = async () => (await client.query('SELECT content FROM scada_site_plans WHERE id = $1', [plan.id])).rows[0]?.content;
    assert.ok(await stored(), '版本用到的平面圖要保留');

    // 損壞、不相容或內容不符的檔案一律拒絕，版本與設定不變
    const before = [await configuration(client), await read(versionsPath)];
    const repack = changes => {
      const next = new Map(entries);
      for (const [name, value] of Object.entries(changes)) if (value === null) next.delete(name); else next.set(name, Buffer.from(value));
      return writeZip(next);
    };
    const manifest = JSON.parse(entries.get('manifest.json'));
    const manifested = (changes, more = {}) => repack({ 'manifest.json': JSON.stringify({ ...manifest, ...changes }), ...more });
    const otherSoftware = change => {
      const content = JSON.parse(entries.get('content.json'));
      change(content);
      const text = JSON.stringify(content);
      return manifested({ structure: 'other', contentSha256: createHash('sha256').update(text).digest('hex') }, { 'content.json': text });
    };
    const partial = JSON.stringify({ scada_site_pages: [] });
    for (const [reason, bytes, code] of [
      ['不是壓縮檔', Buffer.from('not a zip'), 400],
      ['截斷', file.subarray(0, file.length - 200), 400],
      ['缺少說明', repack({ 'manifest.json': null }), 400],
      ['內容被改過', repack({ 'content.json': '{}' }), 400],
      ['缺資料表', manifested({ contentSha256: createHash('sha256').update(partial).digest('hex') }, { 'content.json': partial }), 400],
      ['缺圖檔', repack({ [`plans/${plan.id}`]: null }), 400],
      ['圖檔不是圖片', manifested({ plans: manifest.plans.map(item => ({ ...item, sha256: createHash('sha256').update('x').digest('hex') })) },
        { [`plans/${plan.id}`]: 'x' }), 400],
      ['多出路徑', repack({ '../evil.txt': 'x' }), 400],
      ['含有未知設定', otherSoftware(content => content.scada_site_pages.forEach(page => { page.removed_setting = 'x'; })), 409],
      ['缺少必要設定', otherSoftware(content => content.scada_site_pages.forEach(page => { delete page.name; })), 409],
    ]) {
      const response = await importFile(bytes);
      assert.equal(response.status, code, reason + ' ' + await response.text());
    }
    await status(403, await importFile(file, operator));
    assert.deepEqual([await configuration(client), await read(versionsPath)], before);
    console.log('PASS: config-versions / damaged, altered or incompatible project files are refused without changes');

    // 較舊的軟體匯出的檔案：沒有之後新增的欄位與資料表
    const older = await ok(await importFile(otherSoftware(content => {
      content.scada_site_pages.forEach(page => { delete page.kind; });
      content.scada_equipment.forEach(item => { delete item.show_beside_plan; });
      delete content.scada_meter_sampling_defaults;
    })), 201);
    created.push(older.id);
    assert.equal(older.compatible, true);
    assert.equal((await read(versionsPath)).find(item => item.id === older.id).compatible, true);
    await ok(await restore(older.id));
    const { rows: [{ kind }] } = await client.query(`INSERT INTO scada_site_pages (id, name, sort_order)
      VALUES (gen_random_uuid(), 'CV 預設值', 999) RETURNING kind`);
    await client.query(`DELETE FROM scada_site_pages WHERE name = 'CV 預設值'`);
    const upgraded = await configuration(client);
    const byId = rows => rows.toSorted((a, b) => a.id.localeCompare(b.id));
    assert.deepEqual(byId(upgraded.scada_site_pages), byId(original.scada_site_pages.map(page => ({ ...page, kind }))));
    assert.deepEqual(byId(upgraded.scada_equipment),
      byId(original.scada_equipment.map(item => ({ ...item, show_beside_plan: false }))));
    const others = { scada_site_pages: [], scada_equipment: [] };
    assert.deepEqual({ ...upgraded, ...others }, { ...original, ...others });
    console.log('PASS: config-versions / a project file from older software is applied with defaults for newer settings');

    // 換主機：沒有這個版本，也沒有這張圖與任何版面
    await clearLayouts();
    for (const id of [version.id, older.id]) await status(204, await send('DELETE', `${versionsPath}/${id}`));
    // 退回時自動存下的版本也用到這張圖
    await client.query(`DELETE FROM scada_config_versions WHERE kind = 'auto'`);
    await saveSite(site.pages);
    assert.equal(await stored(), undefined, '沒有版本使用的舊圖會被清除');
    const imported = await ok(await importFile(file), 201);
    created.push(imported.id);
    assert.deepEqual([imported.name, imported.kind, imported.compatible], ['含平面圖', 'manual', true]);
    await ok(await restore(imported.id));
    assert.deepEqual(await configuration(client), original);
    assert.deepEqual(await stored(), image);
    await clearLayouts();
    await saveSite(site.pages);
    console.log('PASS: config-versions / a version exported to a file can be imported and restored with its plans');
  }

  try {
    // 準備一台有點位、警報與讀值的設備
    connections.push(await addConnection(client, 1, 300));
    const module = await addModule(client, connections[0], 1, 'CV 模組', [0, 1, 2], false);
    const [kept, removed] = [await addEquipment('CV 保留的設備'), await addEquipment('CV 會被刪除的設備')];
    const point = (name, index, text) => ({ id: crypto.randomUUID(), name, addressId: module.points[index],
      decode: { mode: 'registers', format: 'uint16' },
      alarm: { enabled: true, condition: 'above', threshold: 50, text, level: 3 } });
    const [first, second, third] = [point('甲', 0, '甲過高'), point('乙', 1, '乙過高'), point('丙', 2, '丙過高')];
    const publish = (equipment, revision, points) =>
      send('PUT', `/api/equipment/${equipment}/points`, { revision, runPointId: null, cardRows: [], points });
    const { revision } = await ok(await publish(kept, 0, [first, second]));
    await ok(await publish(removed, 0, [third]));
    await ok(await send('PUT', `/api/meters/${removed}`,
      { revision: 0, kind: 'electric', points: [{ pointId: third.id, item: 'power' }] }));
    // 電表頁畫面上的設備（伺服器有快取）
    const shown = async () => (await read('/api/screens/energy:electric/snapshot')).equipment.some(item => item.id === removed);
    await waitFor(async () => (await client.query('SELECT 1 FROM scada_point_samples WHERE point_id = $1', [first.id])).rowCount > 0,
      '保留的點位應有讀值');

    // 水電表的量測項目資料表有名為 item 的欄位，存版本與退回須照常運作
    await ok(await send('PUT', `/api/meters/${kept}`,
      { revision: 0, kind: 'electric', items: ['power'], display: ['power'], points: [] }));

    // 權限：操作員不能看、存、退
    const operator = await createUser('version-viewer', [{ id: 'energy', actions: ['view'] }]);
    const stage = await save(' 通訊與設備完成 ', '第一階段');
    const original = await configuration(client);
    const definitions = await structure(client);
    await status(403, await send('GET', versionsPath, undefined, operator));
    await status(403, await send('POST', versionsPath, { name: '越權' }, operator));
    await status(403, await send('POST', restorationsPath, { versionId: stage.id }, operator));
    await status(403, await send('DELETE', `${versionsPath}/${stage.id}`, undefined, operator));
    await status(401, await send('GET', versionsPath, undefined, ''));
    console.log('PASS: config-versions / only engineers can list, save, restore or delete versions');

    // 儲存與清單
    const blank = await (await status(400, await send('POST', versionsPath, { name: ' ' }))).json();
    assert.ok(blank.errors.name);
    const listed = await read(versionsPath);
    assert.deepEqual([listed[0].id, listed[0].name, listed[0].note, listed[0].kind, listed[0].compatible],
      [stage.id, '通訊與設備完成', '第一階段', 'manual', true]);
    assert.ok(listed[0].savedBy && listed[0].savedAt);
    const { rows: [stored] } = await client.query('SELECT content::text AS content FROM scada_config_versions WHERE id = $1', [stage.id]);
    assert.ok(!/protected_password|password_hash/.test(stored.content), '版本不可含密碼');
    console.log('PASS: config-versions / versions are saved with name, note, author and time, without passwords');

    // 之後的修改：調換點位順序並改警報、刪除設備、新增連線與設備
    await ok(await publish(kept, revision, [{ ...second, alarm: { ...second.alarm, text: '改過的警報' } }, first]));
    await removeEquipment(removed);
    connections.push(await addConnection(client, 2, 300));
    const added = await addEquipment('CV 新增的設備');
    const changed = await configuration(client);
    assert.equal(await shown(), false);
    assert.notDeepEqual(changed, original);
    const samples = async () => Number((await client.query(
      'SELECT count(*) FROM scada_point_samples WHERE point_id = $1', [first.id])).rows[0].count);
    const before = await samples();

    // 退回：內容與存版本時相同，歷史讀值保留，並自動存下退回前的狀態
    await ok(await restore(stage.id));
    assert.deepEqual(await configuration(client), original);
    assert.deepEqual(await structure(client), definitions);
    assert.equal(await shown(), true, '退回後畫面立即用新內容');
    assert.ok(await samples() >= before, '保留的點位不可失去歷史讀值');
    const automatic = (await read(versionsPath)).find(item => item.kind === 'auto');
    created.push(automatic.id);
    // 還開著舊畫面的人，用退回前讀到的修訂號儲存會被擋下
    await status(409, await publish(kept, revision, [first]));
    console.log('PASS: config-versions / restoring replaces the whole configuration and keeps history');

    // 退錯了再退回來
    await ok(await restore(automatic.id));
    assert.deepEqual(await configuration(client), changed);
    console.log('PASS: config-versions / the state before a restore can be restored again');

    // 不相容與失敗：設定、結構都不變
    const unchanged = async (code, versionId) => {
      const refused = await (await status(409, await restore(versionId))).json();
      assert.equal(refused.code, code);
      assert.ok(refused.detail);
      assert.deepEqual(await configuration(client), changed);
      assert.deepEqual(await structure(client), definitions);
    };
    const broken = await save('內容損壞');
    await client.query(`UPDATE scada_config_versions SET content = content || '{"scada_equipment": []}' WHERE id = $1`, [broken.id]);
    await unchanged('restoreFailed', broken.id);
    const old = await save('舊版軟體');
    await client.query(`UPDATE scada_config_versions SET structure = 'old',
      content = jsonb_set(content, '{scada_equipment,0,removed_setting}', '"x"') WHERE id = $1`, [old.id]);
    assert.equal((await read(versionsPath)).find(item => item.id === old.id).compatible, false);
    await unchanged('incompatible', old.id);
    await status(404, await restore(crypto.randomUUID()));
    console.log('PASS: config-versions / incompatible or failing restores leave the configuration unchanged');

    // 自動版本只留最近 20 個，手動版本不受影響
    await client.query(`INSERT INTO scada_config_versions (id, name, kind, saved_by, saved_at, structure, content)
      SELECT gen_random_uuid(), 'CV 自動 ' || number, 'auto', 'bdd', now() - number * interval '1 day', 'old', '{}'
      FROM generate_series(1, 20) AS number`);
    await ok(await restore(stage.id));
    const remaining = await read(versionsPath);
    assert.equal(remaining.filter(item => item.kind === 'auto').length, 20);
    assert.ok(!remaining.some(item => item.name === 'CV 自動 20'));
    assert.ok(remaining.some(item => item.id === stage.id));
    assert.deepEqual(await configuration(client), original);
    assert.ok(!original.scada_equipment.some(item => item.id === added));
    await status(204, await send('DELETE', `${versionsPath}/${stage.id}`));
    await status(404, await send('DELETE', `${versionsPath}/${stage.id}`));
    console.log('PASS: config-versions / automatic versions are limited to 20 and manual versions stay until deleted');

    await verifyProjectFiles(kept, [first.id, second.id]);

    const audit = await read('/api/audit?limit=200');
    for (const [operation, outcome] of [['config.version.create', '201'], ['config.version.create', '403'],
      ['config.version.delete', '204'], ['config.restore', '200'], ['config.restore', '403'], ['config.restore', '409'],
      ['config.version.export', '200'], ['config.version.export', '403'], ['config.version.import', '201'],
      ['config.version.import', '400'], ['config.version.import', '403']]) {
      assert.ok(audit.some(event => event.operation === operation && event.outcome === outcome), `${operation} ${outcome}`);
    }
    console.log('PASS: config-versions / saving and restoring are audited, including rejections');

    // 規格 config-versions「存檔的操作紀錄」：看得出是哪一份存檔，刪除後仍有名稱
    const recorded = (operation, outcome, name) => {
      const event = audit.find(item => item.operation === operation && item.outcome === outcome && item.targetName === name);
      assert.ok(event, `${operation} ${outcome} 應記錄「${name}」：` + JSON.stringify(audit
        .filter(item => item.operation === operation && item.outcome === outcome).map(item => item.targetName)));
      return event;
    };
    const names = (operation, outcome) => audit.filter(item => item.operation === operation && item.outcome === outcome)
      .map(item => item.targetName);
    recorded('config.version.create', '201', `${stage.name}（已刪除）`);
    recorded('config.version.delete', '204', `${stage.name}（已刪除）`);
    recorded('config.restore', '200', `${stage.name}（已刪除）`);
    recorded('config.restore', '409', '內容損壞');
    recorded('config.restore', '409', '舊版軟體');
    assert.ok(names('config.version.import', '201').every(name => name.startsWith('含平面圖')), '匯入應記錄存檔名稱');
    const isExported = name => name.startsWith('含平面圖');
    const exportedBy = outcome => audit.find(item => item.operation === 'config.version.export' && item.outcome === outcome
      && isExported(item.targetName ?? ''))?.actor;
    assert.ok(exportedBy('200') && exportedBy('403'), '匯出應記錄存檔名稱與帳號');
    assert.notEqual(exportedBy('200'), exportedBy('403'));
    console.log('PASS: config-versions / 操作紀錄看得出是誰對哪一份存檔匯出、匯入、還原或刪除');
  } finally {
    await cleanup();
    for (const name of ['CV 保留的設備', 'CV 會被刪除的設備', 'CV 新增的設備']) {
      const { rows } = await client.query('SELECT id FROM scada_equipment WHERE name = $1', [name]);
      for (const { id } of rows) await send('DELETE', `/api/equipment/${id}`);
    }
    for (const id of connections) {
      const { rows } = await client.query('SELECT device_id FROM scada_modbus_devices WHERE connection_id = $1', [id]);
      for (const { device_id: device } of rows) await send('DELETE', `/api/acquisition/modules/${device}`);
      await send('DELETE', `/api/acquisition/connections/${id}`);
    }
    await client.query('DELETE FROM scada_config_versions WHERE NOT id = ANY($1::uuid[])', [earlier.map(row => row.id)]);
  }
}

export const scenario = {
  name: 'config-versions',
  order: 490,
  run: ({ url, administrator, client }) => verifyConfigVersions(client, url, administrator),
};
