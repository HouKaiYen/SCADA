import assert from 'node:assert/strict';
import { energyContext } from './energy-context.mjs';
import { addConnection, addModule, waitFor } from './modbus-slave.mjs';

const versionsPath = '/api/config/versions';
const restorationsPath = '/api/config/restorations';

/** 不屬於工程設定的資料表：退回版本不會改變它們的內容，也不列入比對。 */
const runtimeTables = new Set([
  '__EFMigrationsHistory', 'scada_accounts', 'scada_alarm_events', 'scada_audit_events', 'scada_config_versions',
  'scada_demand_shedding_active', 'scada_demand_shedding_commands', 'scada_demand_shedding_events',
  'scada_demand_simulation_runs', 'scada_equipment_control_audit', 'scada_equipment_schedule_runs',
  'scada_meter_comparison_subjects', 'scada_meter_comparisons', 'scada_offline_license', 'scada_point_arming',
  'scada_point_binding_changes', 'scada_point_samples', 'scada_virtual_button_states',
]);

/** 全部工程設定資料表的內容（不含修訂號），用來確認退回前後完全相同。 */
async function configuration(client) {
  const { rows } = await client.query(`SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`);
  const contents = {};
  for (const { name } of rows.filter(row => !runtimeTables.has(row.name))) {
    const result = await client.query(`SELECT to_jsonb(t) - 'revision' - 'Revision' - 'version' AS row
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
    await waitFor(async () => (await client.query('SELECT 1 FROM scada_point_samples WHERE point_id = $1', [first.id])).rowCount > 0,
      '保留的點位應有讀值');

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
    assert.notDeepEqual(changed, original);
    const samples = async () => Number((await client.query(
      'SELECT count(*) FROM scada_point_samples WHERE point_id = $1', [first.id])).rows[0].count);
    const before = await samples();

    // 退回：內容與存版本時相同，歷史讀值保留，並自動存下退回前的狀態
    await ok(await restore(stage.id));
    assert.deepEqual(await configuration(client), original);
    assert.deepEqual(await structure(client), definitions);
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
    await client.query(`UPDATE scada_config_versions SET structure = 'old' WHERE id = $1`, [old.id]);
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

    const audit = await read('/api/audit?limit=200');
    for (const [operation, outcome] of [['config.version.create', '201'], ['config.version.create', '403'],
      ['config.version.delete', '204'], ['config.restore', '200'], ['config.restore', '403'], ['config.restore', '409']]) {
      assert.ok(audit.some(event => event.operation === operation && event.outcome === outcome), `${operation} ${outcome}`);
    }
    console.log('PASS: config-versions / saving and restoring are audited, including rejections');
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
