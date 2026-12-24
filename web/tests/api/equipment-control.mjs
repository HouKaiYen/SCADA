import assert from 'node:assert/strict';
import { entry, nextMinute, siteTime } from './schedule-fixtures.mjs';
import { roleBody } from './role-fixtures.mjs';

const run = 'c7d0861a-08b2-4ee2-b022-cf69cf30d001';
const speed = 'c7d0861a-08b2-4ee2-b022-cf69cf30d002';
const feedback = 'c7d0861a-08b2-4ee2-b022-cf69cf30d003';
export const controlSettings = {
  [`EquipmentControl__Points__${run}__Writable`]: 'true',
  [`EquipmentControl__Points__${run}__ManualActions__start`]: '1',
  [`EquipmentControl__Points__${run}__ManualActions__stop`]: '0',
  [`EquipmentControl__Points__${speed}__Writable`]: 'true',
  [`EquipmentControl__Points__${speed}__ManualActions__set-speed`]: '60',
  [`EquipmentControl__Points__${speed}__FeedbackPointId`]: feedback,
  [`EquipmentControl__Points__${speed}__FeedbackTimeoutMs`]: '800',
};

export async function verifyEquipmentControl(client, url, administrator) {
  await client.query(`
    WITH device AS (
      INSERT INTO scada_devices(category_code, name, protocol)
      VALUES ('ventilation', 'Control simulator', 'simulation') RETURNING id
    ), points AS (
      INSERT INTO scada_points(id, device_id, name, enabled)
      SELECT fixture.id, device.id, fixture.name, true FROM device CROSS JOIN
        (VALUES ($1::uuid, 'Run'), ($2::uuid, 'Speed'), ($3::uuid, 'Feedback')) AS fixture(id, name)
      RETURNING id, name
    )
    INSERT INTO scada_point_bindings(point_id, address)
    SELECT id, 'control-test-' || name FROM points
  `, [run, speed, feedback]);

  const post = (path, body, cookie) => fetch(url + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });
  const patch = (path, body, cookie) => fetch(url + path, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });
  const account = { username: 'control-viewer', password: 'ControlViewer2026!' };
  assert.equal((await post('/api/accounts', { ...account, role: 'viewer' }, administrator)).status, 201);
  const session = await post('/api/sessions', account);
  assert.equal(session.status, 204);
  const viewer = session.headers.get('set-cookie').split(';')[0];
  const control = (id, value, cookie) => post(`/api/points/${id}/commands`, { value }, cookie);

  assert.equal((await control(run, 1)).status, 401);
  assert.equal((await control(run, 1, viewer)).status, 403);
  const deniedSample = await fetch(url + `/api/points/${run}/latest`, { headers: { Cookie: administrator } });
  if (deniedSample.ok) assert.notEqual((await deniedSample.json()).value, 1);
  assert.equal((await control(feedback, 1, administrator)).status, 403);
  const applied = await control(run, 1, administrator);
  assert.equal(applied.status, 200);
  const appliedResult = await applied.json();
  assert.equal(appliedResult.outcome, 'written');
  assert.equal(appliedResult.feedback, 'confirmed');
  assert.equal(appliedResult.observedValue, 1);
  const delayed = control(speed, 60, administrator);
  let written = false;
  for (let attempt = 0; attempt < 100 && !written; attempt++) {
    const state = await client.query(
      'SELECT "Outcome" FROM scada_equipment_control_audit WHERE "PointId" = $1 AND "Outcome" = $2 AND "Feedback" IS NULL',
      [speed, 'written'],
    );
    written = state.rowCount === 1;
    if (!written) await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(written, true, 'The simulated command must be waiting for its feedback.');
  const queued = Promise.all([control(run, 0, administrator), control(run, 1, administrator)]);
  const timedOut = await delayed;
  assert.equal(timedOut.status, 200);
  const timedOutResult = await timedOut.json();
  assert.equal(timedOutResult.outcome, 'written');
  assert.equal(timedOutResult.feedback, 'timedOut');
  const { rows } = await client.query(
    'SELECT "Actor", "Outcome", "Feedback" FROM scada_equipment_control_audit WHERE "Id" = $1',
    [timedOutResult.id],
  );
  assert.deepEqual(rows, [{ Actor: 'admin', Outcome: 'written', Feedback: 'timedOut' }]);
  // 規格「最後一次為準」：同一批受理的兩筆啟停命令依受理順序都執行，先受理者記錄被後者覆蓋
  const responses = await queued;
  assert.deepEqual(responses.map(response => response.status), [200, 200]);
  const results = await Promise.all(responses.map(response => response.json()));
  const { rows: ordered } = await client.query(`SELECT "Id" AS id, "Value" AS value, "Outcome" AS outcome, "Reason" AS reason,
    "OverriddenById" AS overridden, "ExecutedAt" IS NOT NULL AS executed FROM scada_equipment_control_audit
    WHERE "Id" = ANY($1) ORDER BY "AcceptedAt"`, [results.map(result => result.id)]);
  assert.deepEqual(ordered.map(({ outcome, reason, executed }) => [outcome, reason, executed]),
    [['written', null, true], ['written', null, true]]);
  assert.deepEqual(ordered.map(row => row.overridden), [ordered[1].id, null]);
  // 最後受理者為最終值：取樣追上後等於它
  let latest;
  for (let attempt = 0; attempt < 100 && latest !== ordered[1].value; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 100));
    latest = (await client.query('SELECT value FROM scada_point_samples WHERE point_id = $1 ORDER BY sampled_at DESC LIMIT 1', [run])).rows[0]?.value;
  }
  assert.equal(latest, ordered[1].value);

  // 授權以子系統與設備為單位：run 點位屬設備 A、speed 點位屬設備 B，都在送排風子系統
  const equipmentA = crypto.randomUUID();
  const equipmentB = crypto.randomUUID();
  await client.query(
    "INSERT INTO scada_equipment (id, name, subsystem_id, revision) VALUES ($1, 'Control A', 'ventilation', 0), ($2, 'Control B', 'ventilation', 0)",
    [equipmentA, equipmentB]);
  await client.query(
    "INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit) VALUES ($1, $2, 0, '', '', ''), ($3, $4, 0, '', '', '')",
    [run, equipmentA, speed, equipmentB]);
  const put = (path, body) => fetch(url + path, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: administrator }, body: JSON.stringify(body),
  });
  const saveRole = async (subsystems, devices = []) =>
    assert.equal((await put('/api/roles/start-only', roleBody('Start only', { subsystems, devices }))).status, 200);
  const assign = async roleId => assert.equal((await put('/api/accounts/control-viewer/role', { roleId })).status, 200);
  const ventilation = actions => [{ id: 'ventilation', actions }];
  await saveRole(ventilation(['view', 'controlStart', 'scheduleTime']));
  await assign('start-only');
  assert.equal((await control(run, 1, viewer)).status, 200);
  const stopped = await control(run, 0, viewer);
  assert.equal(stopped.status, 403);
  assert.equal((await control(run, 2, viewer)).status, 403);
  const denied = await client.query(
    'SELECT "Outcome", "ExecutedAt" FROM scada_equipment_control_audit WHERE "Actor" = $1 AND "PointId" = $2 AND "Value" = 0',
    [account.username, run],
  );
  assert.deepEqual(denied.rows, [{ Outcome: 'rejected', ExecutedAt: null }]);

  // 子系統授權涵蓋之後新增的設備：把 run 點位改掛到新建的設備 C，角色不變仍可啟動
  const equipmentC = crypto.randomUUID();
  await client.query("INSERT INTO scada_equipment (id, name, subsystem_id, revision) VALUES ($1, 'Control C', 'ventilation', 0)", [equipmentC]);
  await client.query('UPDATE scada_equipment_points SET equipment_id = $1 WHERE point_id = $2', [equipmentC, run]);
  assert.equal((await control(run, 1, viewer)).status, 200);
  // 對設備 C 排除所有動作後被拒；對設備 C 加入啟動則即使子系統沒有也允許
  await saveRole(ventilation(['view', 'controlStart']), [{ equipmentId: equipmentC, actions: [] }]);
  assert.equal((await control(run, 1, viewer)).status, 403);
  await saveRole(ventilation(['view']), [{ equipmentId: equipmentC, actions: ['controlStart'] }]);
  assert.equal((await control(run, 1, viewer)).status, 200);
  assert.equal((await control(run, 0, viewer)).status, 403);
  await saveRole(ventilation(['view', 'controlStart']));
  // 排程權限不含手動控制
  await saveRole(ventilation(['view', 'scheduleTime']));
  assert.equal((await control(run, 1, viewer)).status, 403);

  const scheduleId = crypto.randomUUID();
  const schedule = '/api/control/schedules/' + scheduleId;
  const editDraft = (definition, revision, cookie) => fetch(url + schedule + '/draft', {
    method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ revision, definition }),
  });
  // 版本 2 的時間到分：草稿先訂在下下個整分，操作人員改為下一個整分
  const soon = siteTime(nextMinute());
  const afterSoon = siteTime(new Date(nextMinute().getTime() + 60000));
  const definition = {
    name: 'BDD 排風機', mode: 'once', date: afterSoon.date, holidays: [], targets: [{ kind: 'control', pointId: run }],
    entries: [entry(afterSoon.time, { target: 0, op: 'set', value: 1 })],
  };
  // 新排程的目標都算新增：沒有增刪排程設備權限者不能建立，工程人員可以
  assert.equal((await editDraft(definition, 0, viewer)).status, 403);
  assert.equal((await editDraft(definition, 0, administrator)).status, 200);
  // 只能調整時間：目標不變時接受
  const later = { ...definition, date: soon.date, entries: [entry(soon.time, { target: 0, op: 'set', value: 1 })] };
  assert.equal((await editDraft(later, 1, viewer)).status, 200);
  // 寫入值不屬於時間表
  const otherValue = { ...later, entries: [entry(soon.time, { target: 0, op: 'set', value: 0 })] };
  assert.equal((await editDraft(otherValue, 2, viewer)).status, 403);
  assert.equal((await post(schedule + '/revisions?revision=2', {}, viewer)).status, 403);
  const unauthorized = {
    ...later,
    targets: [...later.targets, { kind: 'control', pointId: speed }],
    entries: [entry(soon.time, { target: 0, op: 'set', value: 1 }, { target: 1, op: 'set', value: 60 })],
  };
  assert.equal((await editDraft(unauthorized, 2, viewer)).status, 403);
  assert.equal((await patch(schedule + '?revision=2', { enabled: true }, viewer)).status, 403);
  assert.equal((await patch(schedule + '?revision=2', { enabled: false }, viewer)).status, 403);
  assert.equal((await fetch(url + schedule + '?revision=2', { method: 'DELETE', headers: { Cookie: viewer } })).status, 403);
  const stored = await (await fetch(url + schedule, { headers: { Cookie: viewer } })).json();
  assert.equal(stored.revision, 2);
  assert.deepEqual(stored.draft.entries, [{ ...later.entries[0], nextDay: false }]);
  assert.equal(stored.published, null);
  assert.equal(stored.draft.targets.length, 1);
  await assign('viewer');
  assert.equal((await post(schedule + '/revisions?revision=2', {})).status, 401);
  assert.equal((await patch(schedule + '?revision=2', { enabled: true })).status, 401);
  assert.equal((await post(schedule + '/revisions?revision=2', {}, viewer)).status, 403);
  const rejectedState = await client.query(
    'SELECT "Revision", "Published", "Enabled" FROM scada_managed_schedules WHERE "Id" = $1', [scheduleId],
  );
  assert.deepEqual(rejectedState.rows, [{ Revision: 2, Published: null, Enabled: false }]);
  const rejectedRuns = await client.query(
    'SELECT 1 FROM scada_equipment_schedule_runs WHERE "ScheduleId" = $1', [scheduleId],
  );
  assert.equal(rejectedRuns.rowCount, 0);
  assert.equal((await post(schedule + '/revisions?revision=2', {}, administrator)).status, 201);
  // 啟停必須明確指定 enabled：缺少時回 400，排程狀態與修訂號不變
  assert.equal((await patch(schedule + '?revision=3', {}, administrator)).status, 400);
  const unchanged = await client.query(
    'SELECT "Revision", "Enabled" FROM scada_managed_schedules WHERE "Id" = $1', [scheduleId],
  );
  assert.deepEqual(unchanged.rows, [{ Revision: 3, Enabled: false }]);
  assert.equal((await patch(schedule + '?revision=3', { enabled: true }, administrator)).status, 200);
  // 舊的動詞式路徑已移除
  for (const old of ['/publish', '/enable', '/disable']) {
    const status = (await post(schedule + old + '?revision=4', {}, administrator)).status;
    assert.ok([404, 405].includes(status), `${old} 應已移除，實際 ${status}`);
  }
  let executions;
  for (let attempt = 0; attempt < 800; attempt++) {
    executions = await client.query(
      `SELECT "CommandId" FROM scada_equipment_schedule_runs
       WHERE "ScheduleId" = $1 AND "PointId" = $2 AND "Kind" = 'control'`,
      [scheduleId, run],
    );
    if (executions.rows[0]?.CommandId) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(executions.rows[0]?.CommandId);
  const disabled = await patch(schedule + '?revision=4', { enabled: false }, administrator);
  assert.equal(disabled.status, 200);
  const disabledBody = await disabled.json();
  assert.equal(disabledBody.enabled, false);
  assert.equal(disabledBody.revision, 5);
  assert.equal(disabledBody.published.targets[0].pointId, run);
  assert.equal((await fetch(url + schedule + '?revision=5', { method: 'DELETE', headers: { Cookie: administrator } })).status, 204);
  // 刪除排程一併移除執行紀錄；操作紀錄仍保留控制結果與排程名稱
  assert.equal((await client.query(
    'SELECT 1 FROM scada_equipment_schedule_runs WHERE "ScheduleId" = $1', [scheduleId])).rowCount, 0);
  const history = await client.query(
    'SELECT "SourceName" FROM scada_equipment_control_audit WHERE "Id" = $1', [executions.rows[0].CommandId]);
  assert.deepEqual(history.rows, [{ SourceName: 'BDD 排風機' }]);
  const { rows: scheduleAudit } = await client.query(
    'SELECT "Operation", "Actor", "StatusCode" FROM scada_audit_events WHERE "Target" = $1',
    [scheduleId],
  );
  for (const [operation, actor, status] of [
    ['schedule.publish', 'anonymous', 401],
    ['schedule.update', 'anonymous', 401],
    ['schedule.publish', account.username, 403],
    ['schedule.publish', 'admin', 201],
    ['schedule.enable', 'admin', 200],
    ['schedule.disable', 'admin', 200],
  ]) {
    assert.ok(scheduleAudit.some(row => row.Operation === operation && row.Actor === actor && row.StatusCode === status),
      `Missing audit for ${operation} by ${actor} with status ${status}`);
  }
  // 移除本情境建立的設備（含設備點位與角色例外），不影響後續設備情境
  await client.query('DELETE FROM scada_equipment WHERE id = ANY($1::uuid[])', [[equipmentA, equipmentB, equipmentC]]);
  console.log('PASS: equipment-control / HTTP authorization, simulated write, feedback timeout and conflict audit');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'equipment-control',
  order: 80,
  settings: controlSettings,
  run: async ({ url, administrator, client }) => {
    await verifyEquipmentControl(client, url, administrator);
  },
};
