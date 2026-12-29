import assert from 'node:assert/strict';

/**
 * 刪除點位時背景採集剛好存進一筆讀值：先放一筆尚未提交的讀值，再送出刪除，
 * 等刪除卡在這筆讀值上才提交。刪除必須成功，讀值也一併移除。
 */
export async function verifyPointRemoval(client, url, administrator) {
  const send = (method, path, body) => fetch(url + path, {
    method, headers: { Cookie: administrator, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const { rows: [link] } = await client.query(`
    INSERT INTO scada_modbus_connections (id, transport, host, port, enabled)
    VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', 21, false) RETURNING id`);
  const { rows: [module] } = await client.query(`
    WITH device AS (
      INSERT INTO scada_devices (category_code, name, protocol) VALUES ('hvac', 'REMOVE-IO', 'modbus') RETURNING id
    ), settings AS (
      INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id) SELECT id, $1, 'tcp', 9 FROM device
    ) SELECT id FROM device`, [link.id]);
  const address = async (offset) => (await client.query(`
    WITH point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
    INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, 'coil', $3 FROM point RETURNING point_id`,
  [module.id, 'A' + offset, offset])).rows[0].point_id;
  const [used, single, inModule] = [await address(0), await address(1), await address(2)];

  const site = await (await send('GET', '/api/site/configuration')).json();
  const page = site.subsystems.find(item => item.id === 'hvac').pageIds[0];
  const equipment = crypto.randomUUID();
  const point = crypto.randomUUID();
  assert.equal((await send('POST', '/api/equipment', { id: equipment, name: '刪除測試', subsystemId: 'hvac', pageId: page })).status, 201);
  const published = await send('PUT', `/api/equipment/${equipment}/points`, { revision: 0, runPointId: null, cardRows: [],
    points: [{ id: point, name: '狀態', addressId: used, decode: { mode: 'direct' }, offText: '關', onText: '開' }] });
  assert.equal(published.status, 200, await published.clone().text());

  const { rows: [{ pid }] } = await client.query('SELECT pg_backend_pid() AS pid');
  /** 讀值尚未提交時送出刪除；等到有連線被它擋住（或刪除先結束）才提交。 */
  const removeWhileSampling = async (pointId, path) => {
    await client.query('BEGIN');
    let status;
    try {
      await client.query(`INSERT INTO scada_point_samples (point_id, sampled_at, value, quality)
        VALUES ($1, now() + interval '1 day', 1, 'good')`, [pointId]);
      const removal = send('DELETE', path).then(response => { status = response.status; });
      for (let i = 0; i < 100 && status === undefined; i++) {
        const { rows } = await client.query('SELECT 1 FROM pg_stat_activity WHERE $1 = ANY (pg_blocking_pids(pid))', [pid]);
        if (rows.length > 0) break;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      await client.query('COMMIT');
      await removal;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
    assert.equal(status, 204, path);
    assert.equal((await client.query('SELECT 1 FROM scada_point_samples WHERE point_id = $1', [pointId])).rowCount, 0);
    assert.equal((await client.query('SELECT 1 FROM scada_points WHERE id = $1', [pointId])).rowCount, 0);
  };

  await removeWhileSampling(point, '/api/equipment/' + equipment);
  console.log('PASS: point-removal / equipment is removed while a sample is being saved');
  await removeWhileSampling(single, '/api/acquisition/addresses/' + single);
  await removeWhileSampling(inModule, '/api/acquisition/modules/' + module.id);
  console.log('PASS: point-removal / address and module are removed while a sample is being saved');
  await client.query('DELETE FROM scada_modbus_connections WHERE id = $1', [link.id]);
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'point-removal',
  needs: ['site-configuration'],
  order: 225,
  run: async ({ url, administrator, client }) => {
    await verifyPointRemoval(client, url, administrator);
  },
};
