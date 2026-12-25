import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { verifyProtocolBindingImport } from './protocol-binding-import.mjs';

export async function verifyBacnetIp(client, url, administrator) {
  const device = createSocket('udp4');
  let received = false;
  device.on('message', () => { received = true; });
  device.bind(0, '127.0.0.1');
  await once(device, 'listening');
  try {
    const { rows: [point] } = await client.query(`
      WITH device AS (
        INSERT INTO scada_devices (category_code, name, protocol)
        VALUES ('hvac', 'Loopback BACnet device', 'bacnetIp') RETURNING id
      ), endpoint AS (
        INSERT INTO scada_bacnet_devices (device_id, address, port)
        SELECT id, '127.0.0.1', $1 FROM device
      ), point AS (
        INSERT INTO scada_points (device_id, name, enabled)
        SELECT id, 'Present value', true FROM device RETURNING id
      )
      INSERT INTO scada_bacnet_points (point_id, object_type, object_instance, property_id)
      SELECT id, 2, 1, 85 FROM point RETURNING point_id
    `, [device.address().port]);
    const headers = { Cookie: administrator };
    for (let attempt = 0; attempt < 90; attempt++) {
      const response = await fetch(url + '/api/points/' + point.point_id + '/latest', { headers });
      if (response.ok) {
        const sample = await response.json();
        assert.equal(received, true);
        assert.equal(sample.value, null);
        assert.equal(sample.quality, 'communicationLost');
        const pointUrl = url + '/api/points/' + point.point_id;
        const bindingUrl = pointUrl + '/binding/bacnet';
        const original = await (await fetch(bindingUrl, { headers })).json();
        const next = { ...original.address, objectInstance: 7 };
        const rebind = (address) => fetch(bindingUrl, {
          method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ expectedAddress: original.address, address }),
        });
        assert.equal((await rebind({ ...next, objectType: 1024 })).status, 400);
        assert.equal((await rebind(next)).status, 200);
        assert.equal((await rebind(next)).status, 409);
        assert.deepEqual((await (await fetch(bindingUrl, { headers })).json()).address, next);
        const history = await (await fetch(pointUrl + '/history', { headers })).json();
        assert.ok(history.some(item => item.sampledAt === sample.sampledAt));
        const changes = await (await fetch(pointUrl + '/binding/changes', { headers })).json();
        assert.equal(changes[0].address, '2:7:85');
        await verifyProtocolBindingImport(url, headers, point.point_id, 'bacnet', '2:7:85', '2:8:85');
        console.log('PASS: point-management / BACnet/IP polling persists timeout quality');
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.fail('BACnet/IP timeout was not persisted.');
  } finally {
    device.close();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'bacnet-ip',
  order: 330,
  run: async ({ url, administrator, client }) => {
    await verifyBacnetIp(client, url, administrator);
  },
};
