import assert from 'node:assert/strict';

export async function verifyReliability(client, url, administrator) {
  const { rows: [device] } = await client.query(`
    INSERT INTO scada_devices (category_code, name, protocol)
    VALUES ('ventilation', 'Reliability fixture', 'simulation') RETURNING id
  `);
  const { rows: [operating, fault] } = await client.query(`
    INSERT INTO scada_points (device_id, name) VALUES ($1, 'Operating'), ($1, 'Fault') RETURNING id
  `, [device.id]);
  const effective = '2020-01-01T00:00:00Z';
  const end = '2020-01-01T00:02:00Z';
  await client.query(`
    INSERT INTO scada_reliability_bindings
      (device_id, effective_at, operating_point_id, operating_value, fault_point_id, fault_value, valid_for_seconds)
    VALUES ($1, $2, $3, 1, $4, 1, 60)
  `, [device.id, effective, operating.id, fault.id]);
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
  const base = url + '/api/reliability/devices/' + device.id;
  const path = base + '/report?' + new URLSearchParams({ from: '2019-12-31T23:59:50Z', to: end });
  assert.equal((await fetch(path)).status, 401);
  const list = await fetch(url + '/api/reliability/devices', { headers });
  assert.equal(list.status, 200);
  assert.ok((await list.json()).some((item) => item.id === device.id));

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
  const binding = await (await fetch(base + '/binding', { headers })).json();
  assert.equal(binding.operatingValue, 2);
  assert.ok(Date.parse(binding.effectiveAt) > Date.parse(end));

  const response = await fetch(path, { headers });
  assert.equal(response.status, 200);
  const report = await response.json();
  assert.equal(report.operatingSeconds, 30);
  assert.equal(report.faultOrMissingSeconds, 60);
  assert.ok(Math.abs(report.percent - 100 / 3) < 1e-10);
  assert.equal(report.intervals[0].from, '2020-01-01T00:00:00Z');
  assert.equal(report.intervals[2].state, 'faultAndMissing');
  assert.ok(report.intervals.every((item) => item.bindingEffectiveAt === '2020-01-01T00:00:00Z'));
  console.log('PASS: reliability-analysis / saved revisions, operating and fault overlap');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'reliability',
  order: 350,
  run: async ({ url, administrator, client }) => {
    await verifyReliability(client, url, administrator);
  },
};
