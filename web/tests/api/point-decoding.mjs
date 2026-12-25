import assert from 'node:assert/strict';

export async function verifyPointDecoding(client, url, administrator) {
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const sourceAddress = 'decoding-fixture-' + crypto.randomUUID();
  const { rows: [{ point_id: source, device_id: deviceId }] } = await client.query(`
    WITH device AS (
      INSERT INTO scada_devices(category_code, name, protocol)
      VALUES ('fire', 'Decoding fixture', 'simulation') RETURNING id
    ), point AS (
      INSERT INTO scada_points(device_id, name, enabled)
      SELECT id, 'Raw fire panel register', true FROM device RETURNING id, device_id
    ), binding AS (
      INSERT INTO scada_point_bindings(point_id, address)
      SELECT id, $1 FROM point RETURNING point_id
    )
    SELECT binding.point_id, point.device_id FROM binding JOIN point ON point.id = binding.point_id
  `, [sourceAddress]);
  const derived = crypto.randomUUID();
  const rule = { mode: 'registerBit', sources: [source], bit: 5 };
  const save = (revision, extra = {}) => fetch(url + '/api/points/' + derived + '/decoding', {
    method: 'PUT', headers, body: JSON.stringify({ revision, rule, ...extra }),
  });
  const latest = async (pointId, predicate) => {
    let current;
    for (let attempt = 0; attempt < 120; attempt++) {
      const response = await fetch(url + '/api/points/' + pointId + '/latest', { headers });
      if (response.ok) {
        current = await response.json();
        if (predicate(current)) return current;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.fail('Expected decoded sample, last response was ' + JSON.stringify(current));
  };
  const simulate = async value => assert.equal((await fetch(url + '/api/simulator/' + sourceAddress, {
    method: 'PUT', headers, body: JSON.stringify({ value }),
  })).status, 204);
  assert.equal((await fetch(url + '/api/points/' + derived + '/decoding')).status, 401);
  const created = await save(0, { deviceId, name: 'Decoded fire state' });
  assert.equal(created.status, 200);
  assert.equal((await created.json()).revision, 1);
  assert.equal((await save(0)).status, 409);
  await simulate(32);
  await latest(derived, item => item.value === 1 && item.quality === 'good');
  await latest(source, item => item.value === 32 && item.quality === 'good');
  const preview = await fetch(url + '/api/point-decoding-previews', {
    method: 'POST', headers, body: JSON.stringify(rule),
  });
  assert.equal(preview.status, 200);
  const payload = await preview.json();
  assert.deepEqual(payload.sources, [{ pointId: source, value: 32, quality: 'good' }]);
  assert.deepEqual(payload.result, { value: 1, quality: 'good' });
  await simulate(null);
  await latest(derived, item => item.value === null && item.quality === 'indeterminate');
  console.log('PASS: point-management / derived configuration, preview, sampling, and source outage');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'point-decoding',
  order: 160,
  run: async ({ url, administrator, client }) => {
    await verifyPointDecoding(client, url, administrator);
  },
};
