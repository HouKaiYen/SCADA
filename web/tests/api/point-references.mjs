import assert from 'node:assert/strict';

export async function verifyPointReferences(client, url, administrator) {
  const headers = { Cookie: administrator };
  const response = await fetch(url + '/api/graphics/demo-fan', { headers });
  assert.equal(response.status, 200);
  const { pointId } = (await response.json()).placements[0];
  const path = url + '/api/points/' + pointId + '/references';
  const alarmId = crypto.randomUUID();
  const interlockId = crypto.randomUUID();
  const scheduleId = crypto.randomUUID();
  const { rows: [{ device_id: deviceId }] } = await client.query(
    'SELECT device_id FROM scada_points WHERE id = $1', [pointId],
  );
  const effectiveAt = '2026-01-01T00:00:00Z';
  const target = { targets: [{ pointId, action: 'start' }] };
  const interlock = { MatchAll: true, Conditions: [{ PointId: pointId }], Actions: [{ PointId: pointId }] };
  await client.query(
    "INSERT INTO scada_alarm_rules (id, name, category, priority) VALUES ($1, 'Reference fixture', 'equipment', 1)",
    [alarmId],
  );
  await client.query('INSERT INTO scada_alarm_sources (rule_id, point_id, active_value) VALUES ($1, $2, 123456)', [alarmId, pointId]);
  await client.query(
    'INSERT INTO scada_reliability_bindings (device_id, effective_at, operating_point_id, operating_value, fault_point_id, fault_value, valid_for_seconds) VALUES ($1, $2, $3, 1, $3, 0, 60)',
    [deviceId, effectiveAt, pointId],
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
      ['graphicPage', 'demo-fan', 'placement'],
      ['alarmRule', alarmId, 'source'],
      ['reliability', deviceId, 'operating'],
      ['reliability', deviceId, 'fault'],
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
      assert.ok(visible.references.some(item => item.kind === 'graphicPage' && item.resourceId === 'demo-fan'));
      assert.equal((await assign('administrator')).status, 200);
      assert.equal((await fetch(path, { headers: operatorHeaders })).status, 403);
    } finally {
      assert.equal((await assign('viewer')).status, 200);
    }
    console.log('PASS: point-management / stable point references across graphic, alarm, reliability, interlock and schedule data');
  } finally {
    await client.query('DELETE FROM scada_managed_schedules WHERE "Id" = $1', [scheduleId]);
    await client.query('DELETE FROM scada_equipment_interlock_rules WHERE "Id" = $1', [interlockId]);
    await client.query('DELETE FROM scada_reliability_bindings WHERE device_id = $1 AND effective_at = $2', [deviceId, effectiveAt]);
    await client.query('DELETE FROM scada_alarm_sources WHERE rule_id = $1', [alarmId]);
    await client.query('DELETE FROM scada_alarm_rules WHERE id = $1', [alarmId]);
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'point-references',
  order: 130,
  run: async ({ url, administrator, client }) => {
    await verifyPointReferences(client, url, administrator);
  },
};
