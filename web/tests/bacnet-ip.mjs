import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';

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
