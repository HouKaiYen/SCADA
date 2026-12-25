import assert from 'node:assert/strict';

export async function verifyEnergyUsage(database, url, administrator) {
  const { rows: points } = await database.query(`
    WITH devices AS (
      INSERT INTO scada_devices(category_code, name)
      VALUES ('power', 'Energy meter'), ('water', 'Water meter') RETURNING id, category_code
    )
    INSERT INTO scada_points(device_id, name, enabled)
    SELECT id, category_code, true FROM devices RETURNING id, name
  `);
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  for (const point of points) {
    await database.query(`
      INSERT INTO scada_point_samples(point_id, sampled_at, value, quality)
      VALUES ($1,'2026-01-01T00:00:00Z',100,'good'), ($1,'2026-01-01T01:00:00Z',105,'good'),
             ($1,'2026-01-01T02:00:00Z',NULL,'communicationLost')
    `, [point.id]);
    const base = url + '/api/energy/points/' + point.id + '/usage';
    const range = '?from=2026-01-01T00:00:00Z&to=2026-01-01T02:00:00Z';
    assert.equal((await fetch(base + range)).status, 401);
    assert.equal((await fetch(base, { headers })).status, 400);
    const response = await fetch(base + range, { headers });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.pointId, point.id);
    assert.equal(result.unit, point.name === 'power' ? 'kWh' : 'm³');
    assert.equal(result.total, 5);
    assert.deepEqual(result.intervals.map(({ usage, quality }) => [usage, quality]), [[5, 'good'], [null, 'missing']]);
  }
  console.log('PASS: energy-management / meter, electricity and water usage with missing intervals');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'energy-usage',
  order: 170,
  run: async ({ url, administrator, client }) => {
    await verifyEnergyUsage(client, url, administrator);
  },
};
