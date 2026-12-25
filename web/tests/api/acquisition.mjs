import { verifyRealtimeNotification } from './realtime.mjs';
import assert from 'node:assert/strict';

export async function verifyAcquisition(client, url, administrator) {
  const address = crypto.randomUUID();
  const { rows: [point] } = await client.query(`
    WITH device AS (
      INSERT INTO scada_devices (category_code, name, protocol)
      VALUES ('ventilation', 'Simulated equipment', 'simulation') RETURNING id
    ), point AS (
      INSERT INTO scada_points (device_id, name, enabled)
      SELECT id, 'Simulated measurement', true FROM device RETURNING id
    )
    INSERT INTO scada_point_bindings (point_id, address)
    SELECT id, $1 FROM point RETURNING point_id
  `, [address]);
  const base = url + '/api/points/' + point.point_id;
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const setValue = (value, authorizedHeaders = headers) =>
    fetch(url + '/api/simulator/' + address, {
      method: 'PUT', headers: authorizedHeaders, body: JSON.stringify({ value }),
    });

  assert.equal((await fetch(base + '/history')).status, 401);
  assert.equal((await setValue(999, { 'Content-Type': 'application/json' })).status, 401);

  async function waitForQuality(value, quality) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const response = await fetch(base + '/latest', { headers });
      if (response.ok) {
        const sample = await response.json();
        if (sample.value === value && sample.quality === quality) {
          assert.ok(Number.isFinite(Date.parse(sample.sampledAt)));
          return sample;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.fail(`Latest point did not become ${quality} with value ${value}`);
  }

  assert.equal((await setValue(12)).status, 204);
  const first = await waitForQuality(12, 'good');
  assert.equal((await setValue(21)).status, 204);
  const second = await waitForQuality(21, 'good');
  assert.equal((await setValue(null)).status, 204);
  const gap = await waitForQuality(null, 'communicationLost');
  assert.equal((await setValue(30)).status, 204);
  const recovered = await waitForQuality(30, 'good');

  const response = await fetch(base + '/history', { headers });
  assert.equal(response.status, 200);
  const history = await response.json();
  assert.deepEqual(history.slice(-4), [first, second, gap, recovered]);
  for (let index = 1; index < history.length; index++) {
    assert.ok(Date.parse(history[index - 1].sampledAt) < Date.parse(history[index].sampledAt));
  }
  console.log('PASS: point-management / 設備分類與採集驗收');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'acquisition',
  order: 70,
  run: async ({ url, administrator, client }) => {
    await verifyRealtimeNotification(url, administrator, 'PointSamplesChanged',
    () => verifyAcquisition(client, url, administrator));
  },
};
