import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { plugLicensedDrive } from './licensing.mjs';

// OpenSpec access-and-licensing / 點位額度驗收.
export async function verifyPointQuota(url, cookie) {
  const client = new pg.Client();
  await client.connect();
  let unplug;
  try {
    const device = randomUUID();
    const points = Array.from({ length: 22 }, () => randomUUID());
    await client.query(
      "INSERT INTO scada_devices (id, category_code, name) VALUES ($1, 'ventilation', 'quota fixture')",
      [device],
    );
    await client.query(
      "INSERT INTO scada_points (id, device_id, name, is_calculated) SELECT id,$1,'quota fixture',idx=22 FROM unnest($2::uuid[]) WITH ORDINALITY AS p(id,idx)",
      [device, points],
    );

    const { rows: [{ total: used }] } = await client.query(
      'SELECT count(*)::int AS total FROM scada_points WHERE enabled AND NOT is_calculated');
    unplug = await plugLicensedDrive(url, cookie, client, used + 20);
    const batch = (pointIds) => fetch(url + '/api/points', {
      method: 'PATCH',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ pointIds, enabled: true }),
    });

    assert.equal((await batch([points[0], ...points.slice(0, 19)])).status, 200);
    assert.equal((await batch(points.slice(19, 21))).status, 409);
    const count = async () => (await client.query(
      'SELECT count(*)::int AS total FROM scada_points WHERE enabled AND NOT is_calculated AND device_id=$1',
      [device],
    )).rows[0].total;
    assert.equal(await count(), 19);
    assert.equal((await batch([points[21]])).status, 200);
    const concurrent = await Promise.all(points.slice(19, 21).map(async (id) => (await batch([id])).status));
    assert.deepEqual(concurrent.sort(), [200, 409]);
    assert.equal(await count(), 20);
    console.log('PASS: access-and-licensing / 點位額度驗收');
  } finally {
    await unplug?.();
    await client.end();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'point-quota',
  order: 40,
  run: async ({ url, administrator }) => {
    await verifyPointQuota(url, administrator);
  },
};
