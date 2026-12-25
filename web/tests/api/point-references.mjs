import assert from 'node:assert/strict';
import { createSubsystemGraphic, demoPoint } from './role-fixtures.mjs';

export async function verifyPointReferences(client, url, administrator) {
  const headers = { Cookie: administrator };
  const { id: pointId } = await demoPoint(client);
  const path = url + '/api/points/' + pointId + '/references';
  const alarmId = crypto.randomUUID();
  const interlockId = crypto.randomUUID();
  const scheduleId = crypto.randomUUID();
  // 可靠度只能引用設備點位：暫時把這個點位掛在一台設備上
  const equipmentId = crypto.randomUUID();
  await client.query("INSERT INTO scada_equipment (id, name, subsystem_id, revision) VALUES ($1, 'Reference fixture', 'hvac', 1)", [equipmentId]);
  await client.query(
    "INSERT INTO scada_equipment_points (equipment_id, point_id, display_order, off_text, on_text, unit) VALUES ($1, $2, 0, '', '', '')",
    [equipmentId, pointId],
  );
  const effectiveAt = '2026-01-01T00:00:00Z';
  // 圖控引用：這個點位另外放在一個子系統頁面上
  const graphic = await createSubsystemGraphic(client, 'ventilation');
  const target = { targets: [{ pointId, action: 'start' }] };
  const interlock = { MatchAll: true, Conditions: [{ PointId: pointId }], Actions: [{ PointId: pointId }] };
  await client.query(
    'INSERT INTO scada_graphic_point_markers (subsystem_id, page_id, point_id, x, y) VALUES ($1, $2, $3, 1, 1)',
    ['ventilation', graphic.pageId, pointId],
  );
  await client.query(
    "INSERT INTO scada_alarm_rules (id, name, category, priority) VALUES ($1, 'Reference fixture', 'equipment', 1)",
    [alarmId],
  );
  await client.query('INSERT INTO scada_alarm_sources (rule_id, point_id, active_value) VALUES ($1, $2, 123456)', [alarmId, pointId]);
  await client.query(
    'INSERT INTO scada_reliability_bindings (equipment_id, effective_at, operating_point_id, operating_value, fault_point_id, fault_value, valid_for_seconds) VALUES ($1, $2, $3, 1, $3, 0, 60)',
    [equipmentId, effectiveAt, pointId],
  );
  await client.query(
    'INSERT INTO scada_equipment_interlock_rules ("Id", "Revision", "RunVersion", "Enabled", "Name", "DefinitionJson") VALUES ($1, 1, 1, FALSE, \'BDD reference\', $2)',
    [interlockId, JSON.stringify(interlock)],
  );
  await client.query(
    'INSERT INTO scada_managed_schedules ("Id", "Revision", "Enabled", "Draft", "Published") VALUES ($1, 1, FALSE, $2, $2)',
    [scheduleId, JSON.stringify(target)],
  );

  try {
    assert.equal((await fetch(path)).status, 401);
    const getReferences = async () => {
      const result = await fetch(path, { headers });
      assert.equal(result.status, 200);
      const body = await result.json();
      assert.equal(body.pointId, pointId);
      return body.references;
    };
    const references = await getReferences();
    for (const [kind, resourceId, use] of [
      ['graphicPage', graphic.slug, 'placement'],
      ['alarmRule', alarmId, 'source'],
      ['reliability', equipmentId, 'operating'],
      ['reliability', equipmentId, 'fault'],
      ['interlock', interlockId, 'condition'],
      ['interlock', interlockId, 'action'],
      ['managedSchedule', scheduleId, 'draft'],
      ['managedSchedule', scheduleId, 'published'],
    ]) {
      assert.ok(references.some(reference => reference.kind === kind && reference.resourceId === resourceId
        && reference.use === use), `missing ${kind} ${use}`);
    }
    assert.equal(Date.parse(references.find(reference => reference.kind === 'reliability').effectiveAt), Date.parse(effectiveAt));
    assert.deepEqual(await getReferences(), references);
    assert.equal((await fetch(url + '/api/points/' + crypto.randomUUID() + '/references', { headers })).status, 404);

    const login = await fetch(url + '/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'control-viewer', password: 'ControlViewer2026!' }),
    });
    assert.equal(login.status, 204);
    const operatorHeaders = { Cookie: login.headers.get('set-cookie').split(';')[0] };
    assert.equal((await fetch(path, { headers: operatorHeaders })).status, 403);
    const assign = roleId => fetch(url + '/api/accounts/control-viewer/role', {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ roleId }),
    });
    assert.equal((await assign('engineer')).status, 200);
    try {
      const limited = await fetch(path, { headers: operatorHeaders });
      assert.equal(limited.status, 200);
      const visible = await limited.json();
      assert.ok(visible.references.some(item => item.kind === 'alarmRule' && item.resourceId === alarmId));
      // 工程人員不受頁面授權限制，看得到全部參照；受限角色只看部分參照待點位設定動作可單獨授權（add-scada-role-permissions 1.4）後補測
      assert.ok(visible.references.some(item => item.kind === 'graphicPage' && item.resourceId === graphic.slug));
      assert.equal((await assign('administrator')).status, 200);
      assert.equal((await fetch(path, { headers: operatorHeaders })).status, 403);
    } finally {
      assert.equal((await assign('viewer')).status, 200);
    }
    console.log('PASS: point-management / stable point references across graphic, alarm, reliability, interlock and schedule data');
  } finally {
    await client.query('DELETE FROM scada_managed_schedules WHERE "Id" = $1', [scheduleId]);
    await client.query('DELETE FROM scada_equipment_interlock_rules WHERE "Id" = $1', [interlockId]);
    await graphic.remove();
    // 只解除點位與設備的關係；點位本身仍供後續情境使用，可靠度設定隨設備刪除
    await client.query('DELETE FROM scada_equipment_points WHERE point_id = $1', [pointId]);
    await client.query('DELETE FROM scada_equipment WHERE id = $1', [equipmentId]);
    await client.query('DELETE FROM scada_alarm_sources WHERE rule_id = $1', [alarmId]);
    await client.query('DELETE FROM scada_alarm_rules WHERE id = $1', [alarmId]);
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'point-references',
  needs: ['acquisition', 'equipment-control'],
  order: 130,
  run: async ({ url, administrator, client }) => {
    await verifyPointReferences(client, url, administrator);
  },
};
