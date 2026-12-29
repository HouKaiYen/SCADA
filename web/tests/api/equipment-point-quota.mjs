import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { energyContext } from './energy-context.mjs';
import { plugLicensedDrive } from './licensing.mjs';

// 規格 equipment-points：額度依啟用的位址數計算、超出點位額度。
async function verifyEquipmentQuota(url, cookie, client) {
  const { send, status, ok, addEquipment, cleanup } = await energyContext(client, url, cookie);
  const total = async () => (await client.query(
    'SELECT count(*)::int AS total FROM scada_points WHERE enabled AND NOT is_calculated')).rows[0].total;
  let unplug;
  const link = randomUUID();
  const device = randomUUID();
  try {
    const equipment = await addEquipment('額度電盤');
    const rivals = [await addEquipment('額度電盤 甲'), await addEquipment('額度電盤 乙')];
    await client.query("INSERT INTO scada_modbus_connections (id, transport, host, port) VALUES ($1, 'tcp', '127.0.0.1', 29)", [link]);
    await client.query("INSERT INTO scada_devices (id, category_code, name, protocol) VALUES ($1, 'hvac', '額度模組', 'modbus')", [device]);
    await client.query("INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id) VALUES ($1, $2, 'tcp', 1)", [device, link]);
    const address = async (area, offset) => {
      const id = randomUUID();
      await client.query('INSERT INTO scada_points (id, device_id, name, enabled) VALUES ($1, $2, $3, false)', [id, device, area + offset]);
      await client.query('INSERT INTO scada_modbus_points (point_id, area, address) VALUES ($1, $2, $3)', [id, area, offset]);
      return id;
    };
    const [high, , register, mains, generator] = [await address('holdingRegister', 0), await address('holdingRegister', 1),
      await address('holdingRegister', 9), await address('discreteInput', 0), await address('discreteInput', 1)];
    const point = (name, addressId, decode, more = {}) => ({ id: randomUUID(), name, addressId, decode, ...more });
    const body = {
      revision: 0, runPointId: null, cardRows: [],
      points: [
        point('溫度', high, { mode: 'registers', format: 'float32' }),
        ...Array.from({ length: 16 }, (_, bit) => point('位元 ' + bit, register, { mode: 'registerBit', bit })),
        point('電源', mains, { mode: 'bitCombo', additionalAddressIds: [generator] },
          { states: [{ code: 1, text: '台電' }, { code: 2, text: '發電機' }] }),
      ],
    };
    const before = await total();
    unplug = await plugLicensedDrive(url, cookie, client, before + 4);
    const path = `/api/equipment/${equipment}/points`;
    const { errors } = await ok(await send('PUT', path, body), 400);
    assert.match(errors.points[0], new RegExp(`需要 ${before + 5} 點，授權 ${before + 4} 點`));
    assert.equal(await total(), before);
    assert.deepEqual((await ok(await send('GET', path))).points, []);
    await unplug();
    unplug = await plugLicensedDrive(url, cookie, client, before + 5);
    await status(200, await send('PUT', path, body));
    assert.equal(await total(), before + 5);

    // 剩 1 點時兩台設備同時各分配 1 個位址：只有一台成功
    await unplug();
    unplug = await plugLicensedDrive(url, cookie, client, before + 6);
    const spare = [await address('holdingRegister', 20), await address('holdingRegister', 21)];
    const results = await Promise.all(rivals.map((id, index) => send('PUT', `/api/equipment/${id}/points`,
      { ...body, points: [point('讀值', spare[index], { mode: 'registers', format: 'uint16' })] })));
    assert.deepEqual(results.map(response => response.status).sort(), [200, 400]);
    assert.equal(await total(), before + 6);
    console.log('PASS: equipment-points / 額度依啟用的位址數計算、超出點位額度');
  } finally {
    await unplug?.();
    await cleanup();
    // 採集可能同時寫入離線讀值：鎖住讀值表，連同讀值一起刪除
    await client.query('BEGIN');
    await client.query('LOCK TABLE scada_point_samples IN SHARE ROW EXCLUSIVE MODE');
    await client.query('DELETE FROM scada_modbus_points WHERE point_id IN (SELECT id FROM scada_points WHERE device_id = $1)', [device]);
    await client.query('DELETE FROM scada_point_samples WHERE point_id IN (SELECT id FROM scada_points WHERE device_id = $1)', [device]);
    await client.query('DELETE FROM scada_points WHERE device_id = $1', [device]);
    await client.query('COMMIT');
    await client.query('DELETE FROM scada_modbus_devices WHERE device_id = $1', [device]);
    await client.query('DELETE FROM scada_devices WHERE id = $1', [device]);
    await client.query('DELETE FROM scada_modbus_connections WHERE id = $1', [link]);
  }
}

export const scenario = {
  name: 'equipment-point-quota',
  order: 492,
  run: ({ url, administrator, client }) => verifyEquipmentQuota(url, administrator, client),
};
