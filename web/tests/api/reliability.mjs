import assert from 'node:assert/strict';
import { verifyEquipmentReliability } from './reliability-equipment.mjs';

// 沒有指定頁面的設備與兩個點位；情境結束時刪除設備，設定隨之刪除。
async function createSignals(client, name) {
  const { rows: [device] } = await client.query(`
    INSERT INTO scada_devices (category_code, name, protocol)
    VALUES ('ventilation', $1, 'simulation') RETURNING id`, [name]);
  const { rows: points } = await client.query(`
    INSERT INTO scada_points (device_id, name) VALUES ($1, 'Operating'), ($1, 'Fault') RETURNING id`, [device.id]);
  const { rows: [equipment] } = await client.query(`
    INSERT INTO scada_equipment (id, name, subsystem_id, revision) VALUES (gen_random_uuid(), $1, 'hvac', 1) RETURNING id`, [name]);
  for (const [order, point] of points.entries()) {
    await client.query(`INSERT INTO scada_equipment_points (equipment_id, point_id, display_order, off_text, on_text, unit)
      VALUES ($1, $2, $3, '', '', '')`, [equipment.id, point.id, order]);
  }
  return { equipment, operating: points[0], fault: points[1] };
}

export async function verifyReliability(client, url, administrator) {
  const { equipment, operating, fault } = await createSignals(client, 'Reliability fixture');
  const effective = '2020-01-01T00:00:00Z';
  const end = '2020-01-01T00:02:00Z';
  await client.query(`
    INSERT INTO scada_reliability_bindings
      (equipment_id, effective_at, operating_point_id, operating_value, fault_point_id, fault_value, valid_for_seconds)
    VALUES ($1, $2, $3, 1, $4, 1, 60)
  `, [equipment.id, effective, operating.id, fault.id]);
  await client.query(`
    INSERT INTO scada_point_samples (point_id, sampled_at, value, quality) VALUES
      ($1, $3, 1, 'good'),
      ($1, '2020-01-01T00:00:45Z', NULL, 'communicationLost'),
      ($1, '2020-01-01T00:01:30Z', 0, 'good'),
      ($2, $3, 0, 'good'),
      ($2, '2020-01-01T00:00:30Z', 1, 'good'),
      ($2, '2020-01-01T00:01:30Z', 0, 'good')
  `, [operating.id, fault.id, effective]);

  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const base = url + '/api/reliability/equipment/' + equipment.id;
  const path = base + '/report?' + new URLSearchParams({ from: '2019-12-31T23:59:50Z', to: end });
  assert.equal((await fetch(path)).status, 401);
  const listed = async () => (await (await fetch(url + '/api/reliability/equipment', { headers })).json())
    .find((item) => item.equipmentId === equipment.id);
  assert.equal((await listed()).operatingPointId, operating.id);

  const saved = await fetch(base + '/binding', {
    method: 'PUT', headers, body: JSON.stringify({
      operatingPointId: operating.id,
      operatingValue: 2,
      faultPointId: fault.id,
      faultValue: 1,
      validForSeconds: 60,
    }),
  });
  assert.equal(saved.status, 200);
  const binding = await listed();
  assert.equal(binding.operatingValue, 2);
  assert.ok(Date.parse(binding.effectiveAt) > Date.parse(end));

  const response = await fetch(path, { headers });
  assert.equal(response.status, 200);
  const report = await response.json();
  assert.equal(report.operatingSeconds, 30);
  assert.equal(report.overloadSeconds, 60);
  assert.equal(report.offlineSeconds, 0);
  assert.ok(Math.abs(report.percent - 100 / 3) < 1e-10);
  assert.equal(report.intervals[0].from, '2020-01-01T00:00:00Z');
  assert.equal(report.intervals[2].state, 'faultAndMissing');
  assert.ok(report.intervals.every((item) => item.bindingEffectiveAt === '2020-01-01T00:00:00Z'));
  await client.query('DELETE FROM scada_equipment WHERE id = $1', [equipment.id]);
  console.log('PASS: reliability-analysis / saved revisions, operating and fault overlap');
}

// 運轉 90 小時、過載 10 小時（其間運轉點位仍成立）、通訊中斷 5 小時後恢復
async function verifyOfflineCountedApart(client, url, administrator) {
  const { equipment, operating, fault } = await createSignals(client, 'Reliability offline fixture');
  const start = Date.parse('2020-02-01T00:00:00Z');
  const at = (hours) => new Date(start + hours * 3_600_000).toISOString();
  await client.query(`
    INSERT INTO scada_reliability_bindings
      (equipment_id, effective_at, operating_point_id, operating_value, fault_point_id, fault_value, valid_for_seconds)
    VALUES ($1, $2, $3, 1, $4, 1, 86400)
  `, [equipment.id, at(0), operating.id, fault.id]);
  const sample = (point, hours, value) => client.query(
    'INSERT INTO scada_point_samples (point_id, sampled_at, value, quality) VALUES ($1, $2, $3, $4)',
    [point.id, at(hours), value, value === null ? 'communicationLost' : 'good']);
  for (const hours of [0, 20, 40, 60, 80]) {
    await sample(operating, hours, 1);
    await sample(fault, hours, 0);
  }
  await sample(fault, 90, 1);
  for (const [hours, value] of [[100, null], [105, 0]]) {
    await sample(operating, hours, value);
    await sample(fault, hours, value);
  }

  const query = new URLSearchParams({ from: at(0), to: at(110) });
  const report = await (await fetch(
    url + '/api/reliability/equipment/' + equipment.id + '/report?' + query,
    { headers: { Cookie: administrator } })).json();
  assert.equal(report.operatingSeconds, 90 * 3600);
  assert.equal(report.overloadSeconds, 10 * 3600);
  assert.equal(report.offlineSeconds, 5 * 3600);
  assert.equal(report.percent, 90);
  const offline = report.intervals.filter((item) => item.state === 'missing');
  assert.deepEqual(offline.map((item) => [item.from, item.to].map(Date.parse)),
    [[Date.parse(at(100)), Date.parse(at(105))]]);
  await client.query('DELETE FROM scada_equipment WHERE id = $1', [equipment.id]);
  console.log('PASS: reliability-analysis / offline time counted apart, overload counted once');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'reliability',
  order: 335, // 需在登入限流情境（340）之前登入觀看者
  run: async ({ url, administrator, client }) => {
    await verifyReliability(client, url, administrator);
    await verifyOfflineCountedApart(client, url, administrator);
    await verifyEquipmentReliability(client, url, administrator);
  },
};
