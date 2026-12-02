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
  const power = points.find(point => point.name === 'power');
  const page = url + '/api/graphics/energy-fixture';
  const base64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jKjoAAAAASUVORK5CYII=';
  assert.equal((await fetch(page, {
    method: 'PUT', headers,
    body: JSON.stringify({ title: 'Meter', image: { mediaType: 'image/png', base64 },
      placements: [{ pointId: power.id, x: 0.5, y: 0.5 }] }),
  })).status, 200);
  const graphic = await (await fetch(page, { headers })).json();

  for (const point of points) {
    await database.query(`
      INSERT INTO scada_point_samples(point_id, sampled_at, value, quality)
      VALUES ($1,'2026-01-01T00:00:00Z',100,'good'), ($1,'2026-01-01T01:00:00Z',105,'good'),
             ($1,'2026-01-01T02:00:00Z',NULL,'communicationLost')
    `, [point.id]);
    const pointId = point.name === 'power' ? graphic.placements[0].pointId : point.id;
    const base = url + '/api/energy/points/' + pointId + '/usage';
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
  console.log('PASS: energy-management / shared graphic meter, electricity and water usage with missing intervals');

  const simulation = url + '/api/energy/demand/simulation';
  const input = {
    stageCount: 2,
    stages: [100, 120].map(shedAbove => ({
      shedAbove, restoreAtOrBelow: shedAbove - 10, delaySeconds: 0, devices: [crypto.randomUUID()],
    })),
    readings: [
      { at: '2026-01-01T00:00:00Z', kilowatts: 130 },
      { at: '2026-01-01T00:00:01Z', kilowatts: 80 },
    ],
  };
  const replay = (body, authenticated = true) => fetch(simulation, {
    method: 'POST', headers: authenticated ? headers : { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal((await replay(input, false)).status, 401);
  assert.equal((await replay({ ...input, stageCount: null })).status, 400);
  const result = await replay(input);
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).events.map(({ stage, direction }) => [stage, direction]),
    [[1, 'shed'], [2, 'shed'], [2, 'restore'], [1, 'restore']]);
  console.log('PASS: energy-management / authorized demand replay API and stage events');
}
