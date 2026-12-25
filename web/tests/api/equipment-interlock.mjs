import assert from 'node:assert/strict';

const target = 'c7d0861a-08b2-4ee2-b022-cf69cf30d001';
const secondTarget = 'c7d0861a-08b2-4ee2-b022-cf69cf30d050';
const source = 'c7d0861a-08b2-4ee2-b022-cf69cf30d051';
export const interlockSettings = {
  [`EquipmentControl__Points__${secondTarget}__Writable`]: 'true',
};

export async function verifyEquipmentInterlock(database, url, administrator) {
  await database.query(`
    WITH device AS (
      INSERT INTO scada_devices(category_code, name, protocol)
      VALUES ('lighting', 'Interlock fixture', 'simulation') RETURNING id
    ), points AS (
      INSERT INTO scada_points(id, device_id, name, enabled)
      SELECT fixture.id, device.id, fixture.name, true FROM device CROSS JOIN
        (VALUES ($1::uuid, 'Source'), ($2::uuid, 'Target')) AS fixture(id, name)
      RETURNING id, name
    )
    INSERT INTO scada_point_bindings(point_id, address)
    SELECT id, 'interlock-test-' || name FROM points
  `, [source, secondTarget]);
  const id = crypto.randomUUID();
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const send = (method, path, body, authenticated = true) => fetch(url + path, {
    method,
    headers: authenticated ? headers : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const path = '/api/control/interlocks/' + id;
  const node = (name, config) => ({ id: name, config, x: 0, y: 0 });
  // 來源大於 9 且小於 20 時寫入動作點位
  const definition = (...actions) => ({
    name: 'BDD 跨系統連動',
    nodes: [
      node('p', { kind: 'point', pointId: source }),
      node('gt', { kind: 'compare', op: 'gt', value: 9 }),
      node('lt', { kind: 'compare', op: 'lt', value: 20 }),
      node('and', { kind: 'and' }),
      ...actions.map(([pointId, value], index) =>
        node('a' + index, { kind: 'action', pointId, arming: false, onTrue: value, onFalse: null })),
    ],
    edges: [
      { from: 'p', to: 'gt' }, { from: 'p', to: 'lt' }, { from: 'gt', to: 'and' }, { from: 'lt', to: 'and' },
      ...actions.map((_, index) => ({ from: 'and', to: 'a' + index })),
    ],
  });
  const current = definition([target, 1], [secondTarget, 2]);
  const set = value => send('PUT', '/api/simulator/interlock-test-Source', { value });
  // 存草稿、發布並啟用；revision 為目前修訂號
  async function save(revision, body) {
    assert.equal((await send('PUT', path + '/draft', { revision, definition: body })).status, 200);
    assert.equal((await send('POST', `${path}/revisions?revision=${revision + 1}`)).status, 201);
    assert.equal((await send('PATCH', `${path}?revision=${revision + 2}`, { enabled: true })).status, 200);
  }
  const audits = () => database.query(
    'SELECT "Source", "PointId", "Value", "Feedback" FROM scada_equipment_control_audit WHERE "Actor" = $1 AND "TargetKind" <> \'rule\' ORDER BY "Value"',
    [id],
  ).then(result => result.rows);
  async function until(check) {
    for (let attempt = 0; attempt < 80; attempt++) {
      if (await check()) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.fail('Timed out waiting for interlock state.');
  }
  const sampled = value => database.query(
    'SELECT value FROM scada_point_samples WHERE point_id = $1 ORDER BY sampled_at DESC LIMIT 1', [source],
  ).then(result => result.rows[0]?.value === value);

  // 背景工作寫入即時狀態後，代表已取得起始狀態
  const baseline = () => until(async () => (await database.query(
    'SELECT 1 FROM scada_equipment_interlock_rules WHERE "Id" = $1 AND "RuntimeStateJson" IS NOT NULL', [id])).rowCount === 1);

  assert.equal((await send('PUT', path + '/draft', { revision: 0, definition: current }, false)).status, 401);
  assert.equal((await set(0)).status, 204);
  await until(() => sampled(0));
  await save(0, current);
  assert.equal((await send('PUT', path + '/draft', { revision: 0, definition: current })).status, 409);
  await baseline();
  assert.equal((await set(11)).status, 204);
  await until(async () => (await audits()).filter(row => row.Feedback === 'confirmed').length === 2);
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.deepEqual(await audits(), [
    { Source: 'Interlock', PointId: target, Value: 1, Feedback: 'confirmed' },
    { Source: 'Interlock', PointId: secondTarget, Value: 2, Feedback: 'confirmed' },
  ]);
  await save(3, definition([secondTarget, 3]));
  // 改版時條件已成立只作為起始狀態，不補送；解除後再次成立才執行新動作
  await baseline();
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.equal((await audits()).length, 2);
  assert.equal((await set(0)).status, 204);
  await until(() => sampled(0));
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.equal((await set(11)).status, 204);
  await until(async () => (await audits()).some(row => row.Value === 3 && row.Feedback === 'confirmed'));
  // 連動紀錄帶規則名稱；之後以不同值寫入時記錄覆蓋者
  const { rows: history } = await database.query(`SELECT "Id" AS id, "Value" AS value, "SourceName" AS name, "ScheduleId" AS schedule,
    "Reason" AS reason, "OverriddenById" AS overridden FROM scada_equipment_control_audit
    WHERE "Actor" = $1 AND "PointId" = $2 ORDER BY "AcceptedAt"`, [id, secondTarget]);
  assert.deepEqual(history.map(({ id: _, overridden: __, ...row }) => row), [2, 3].map(value =>
    ({ value, name: 'BDD 跨系統連動', schedule: null, reason: null })));
  assert.deepEqual(history.map(row => row.overridden), [history[1].id, null]);
  assert.equal((await send('PATCH', path + '?revision=5', { enabled: false })).status, 200);
  assert.equal((await set(0)).status, 204);
  await until(() => sampled(0));
  assert.equal((await set(12)).status, 204);
  await until(() => sampled(12));
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.equal((await audits()).length, 3);
  console.log('PASS: equipment-control / cross-system interlock actions, feedback, deduplication, edits and disable');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'equipment-interlock',
  needs: ['equipment-control'],
  order: 90,
  settings: interlockSettings,
  run: async ({ url, administrator, client }) => {
    await verifyEquipmentInterlock(client, url, administrator);
  },
};
