import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:net';

export async function verifyModbusTcp(client, url, administrator) {
  const gateway = createServer((socket) => {
    socket.on('error', () => socket.destroy());
    let input = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      input = Buffer.concat([input, chunk]);
      while (input.length >= 7 && input.length >= 6 + input.readUInt16BE(4)) {
        const length = 6 + input.readUInt16BE(4);
        const frame = input.subarray(0, length);
        input = input.subarray(length);
        const unit = frame[6];
        if (unit === 3) continue;
        assert.equal(frame[7], 3);
        assert.equal(frame.readUInt16BE(8), 0);
        assert.equal(frame.readUInt16BE(10), 1);
        const reply = Buffer.alloc(11);
        frame.copy(reply, 0, 0, 7);
        reply.writeUInt16BE(5, 4);
        reply[7] = 3;
        reply[8] = 2;
        reply.writeUInt16BE(unit * 100, 9);
        socket.write(reply);
      }
    });
  });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  try {
    const { rows: [link] } = await client.query(`
      INSERT INTO scada_modbus_connections (id, transport, host, port)
      VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', $1) RETURNING id
    `, [gateway.address().port]);
    const points = [];
    for (const unit of [1, 2, 3]) {
      const { rows: [point] } = await client.query(`
        WITH device AS (
          INSERT INTO scada_devices (category_code, name, protocol)
          VALUES ('power', 'Loopback Modbus meter', 'modbus') RETURNING id
        ), settings AS (
          INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id)
          SELECT id, $1, 'tcp', $2 FROM device
        ), point AS (
          INSERT INTO scada_points (device_id, name, enabled)
          SELECT id, 'Register 0', true FROM device RETURNING id
        )
        INSERT INTO scada_modbus_points (point_id, area, address)
        SELECT id, 'holdingRegister', 0 FROM point RETURNING point_id
      `, [link.id, unit]);
      points.push(point.point_id);
    }
    const headers = { Cookie: administrator };
    const expected = [[100, 'good'], [200, 'good'], [null, 'communicationLost']];
    for (let attempt = 0; attempt < 70; attempt++) {
      const samples = await Promise.all(points.map(async (point) => {
        const response = await fetch(url + '/api/points/' + point + '/latest', { headers });
        if (!response.ok) return null;
        const sample = await response.json();
        return [sample.value, sample.quality];
      }));
      if (JSON.stringify(samples) === JSON.stringify(expected)) {
        console.log('PASS: point-management / TCP Gateway routes Unit IDs and records a timed-out unit');
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.fail('Modbus TCP values and timeout quality did not match');
  } finally {
    await new Promise((resolve) => gateway.close(resolve));
  }
}
