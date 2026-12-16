import assert from 'node:assert/strict';

const run = 'c7d0861a-08b2-4ee2-b022-cf69cf30d001';
const speed = 'c7d0861a-08b2-4ee2-b022-cf69cf30d002';
const feedback = 'c7d0861a-08b2-4ee2-b022-cf69cf30d003';
export const controlSettings = {
  [`EquipmentControl__Points__${run}__Writable`]: 'true',
  [`EquipmentControl__Points__${run}__ManualRoles__0`]: 'administrator',
  [`EquipmentControl__Points__${run}__ManualActions__start`]: '1',
  [`EquipmentControl__Points__${run}__ManualActions__stop`]: '0',
  [`EquipmentControl__Points__${speed}__Writable`]: 'true',
  [`EquipmentControl__Points__${speed}__ManualRoles__0`]: 'administrator',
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
  const account = { username: 'control-viewer', password: 'ControlViewer2026!' };
  assert.equal((await post('/api/auth/accounts', { ...account, role: 'viewer' }, administrator)).status, 201);
  const session = await post('/api/auth/login', account);
  assert.equal(session.status, 204);
  const viewer = session.headers.get('set-cookie').split(';')[0];
  const control = (id, value, cookie) => post(`/api/points/${id}/control`, { value }, cookie);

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
  const responses = await queued;
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  const displaced = await responses.find(response => response.status === 409).json();
  assert.equal(displaced.outcome, 'superseded');
  const conflict = await client.query('SELECT "Outcome", "ExecutedAt" FROM scada_equipment_control_audit WHERE "Id" = $1', [displaced.id]);
  assert.deepEqual(conflict.rows, [{ Outcome: 'superseded', ExecutedAt: null }]);

  const { rows: [{ device_id: deviceId }] } = await client.query('SELECT device_id FROM scada_points WHERE id = $1', [run]);
  const put = (path, body) => fetch(url + path, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: administrator }, body: JSON.stringify(body),
  });
  const grant = (resourceType, action) => ({ resourceType, resourceId: deviceId, action });
  const saveRole = async grants => assert.equal((await put('/api/auth/roles/start-only', { name: 'Start only', grants })).status, 200);
  const assign = async roleId => assert.equal((await put('/api/auth/accounts/control-viewer/role', { roleId })).status, 200);
  await saveRole([grant('manual-control', 'start'), grant('schedule', 'stop')]);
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
  await saveRole([grant('schedule', 'start')]);
  assert.equal((await control(run, 1, viewer)).status, 403);
  const scheduleId = crypto.randomUUID();
  const schedule = '/api/control/schedules/' + scheduleId;
  const editDraft = (definition, revision, cookie) => fetch(url + schedule + '/draft', {
    method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ revision, definition }),
  });
  const firstAt = new Date(Date.now() + 12000).toISOString();
  const definition = { firstAt, weekly: false, holidays: [], targets: [{ pointId: run, action: 'start' }] };
  await saveRole([grant('schedule', 'edit-start'), grant('schedule', 'view-start')]);
  assert.equal((await editDraft(definition, 0, viewer)).status, 200);
  assert.equal((await post(schedule + '/publish?revision=1', {}, viewer)).status, 403);
  const unauthorized = { ...definition, targets: [...definition.targets, { pointId: speed, action: 'set-speed' }] };
  assert.equal((await editDraft(unauthorized, 1, viewer)).status, 403);
  assert.equal((await post(schedule + '/enable?revision=1', {}, viewer)).status, 403);
  assert.equal((await post(schedule + '/disable?revision=1', {}, viewer)).status, 403);
  assert.equal((await fetch(url + schedule + '?revision=1', { method: 'DELETE', headers: { Cookie: viewer } })).status, 403);
  const stored = await (await fetch(url + schedule, { headers: { Cookie: viewer } })).json();
  assert.equal(stored.revision, 1);
  assert.equal(stored.draft.targets[0].action, 'start');
  assert.equal(stored.published, null);
  assert.equal(stored.draft.targets.length, 1);
  await assign('viewer');
  assert.equal((await post(schedule + '/publish?revision=1', {})).status, 401);
  assert.equal((await post(schedule + '/publish?revision=1', {}, viewer)).status, 403);
  const managedRunId = 'managed:' + scheduleId.replaceAll('-', '') + ':' + run.replaceAll('-', '');
  const rejectedState = await client.query(
    'SELECT "Revision", "Published", "Enabled" FROM scada_managed_schedules WHERE "Id" = $1', [scheduleId],
  );
  assert.deepEqual(rejectedState.rows, [{ Revision: 1, Published: null, Enabled: false }]);
  const rejectedRuns = await client.query(
    'SELECT 1 FROM scada_equipment_schedule_runs WHERE "ScheduleId" = $1', [managedRunId],
  );
  assert.equal(rejectedRuns.rowCount, 0);
  assert.equal((await post(schedule + '/publish?revision=1', {}, administrator)).status, 200);
  assert.equal((await post(schedule + '/enable?revision=2', {}, administrator)).status, 200);
  let executions;
  for (let attempt = 0; attempt < 200; attempt++) {
    executions = await client.query(
      'SELECT "CommandId" FROM scada_equipment_schedule_runs WHERE "ScheduleId" = $1',
      [managedRunId],
    );
    if (executions.rows[0]?.CommandId) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(executions.rows[0]?.CommandId);
  assert.equal((await post(schedule + '/disable?revision=3', {}, administrator)).status, 200);
  assert.equal((await fetch(url + schedule + '?revision=4', { method: 'DELETE', headers: { Cookie: administrator } })).status, 204);
  const { rows: scheduleAudit } = await client.query(
    'SELECT "Operation", "Actor", "StatusCode" FROM scada_audit_events WHERE "Target" = $1',
    [scheduleId],
  );
  for (const [operation, actor, status] of [
    ['schedule.publish', 'anonymous', 401],
    ['schedule.publish', account.username, 403],
    ['schedule.publish', 'admin', 200],
    ['schedule.enable', 'admin', 200],
    ['schedule.disable', 'admin', 200],
  ]) {
    assert.ok(scheduleAudit.some(row => row.Operation === operation && row.Actor === actor && row.StatusCode === status),
      `Missing audit for ${operation} by ${actor} with status ${status}`);
  }
  console.log('PASS: equipment-control / HTTP authorization, simulated write, feedback timeout and conflict audit');
}
