import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { verifyProtocolBindingImport } from './protocol-binding-import.mjs';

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
        const address = frame.readUInt16BE(8);
        assert.ok(address === 0 || (unit === 1 && [7, 8].includes(address)));
        assert.equal(frame.readUInt16BE(10), 1);
        const reply = Buffer.alloc(11);
        frame.copy(reply, 0, 0, 7);
        reply.writeUInt16BE(5, 4);
        reply[7] = 3;
        reply[8] = 2;
        reply.writeUInt16BE(unit * 100 + address, 9);
        socket.write(reply);
      }
    });
  });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  try {
    const { rows: [link] } = await client.query(`
      INSERT INTO scada_modbus_connections (id, transport, host, port, timeout_ms, retries)
      VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', $1, 300, 0) RETURNING id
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
        const urlForPoint = url + '/api/points/' + points[0];
        const binding = urlForPoint + '/binding/modbus';
        const before = await (await fetch(binding, { headers })).json();
        assert.deepEqual(before.address, { area: 'holdingRegister', address: 0 });
        const put = (expectedAddress, address) => fetch(binding, {
          method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ expectedAddress, address: { area: 'holdingRegister', address } }),
        });
        assert.equal((await put(before.address, 65536)).status, 400);
        const updates = await Promise.all([put(before.address, 7), put(before.address, 7)]);
        assert.deepEqual(updates.map(response => response.status).sort(), [200, 409]);
        let applied = false;
        for (let retry = 0; retry < 120; retry++) {
          const latest = await (await fetch(urlForPoint + '/latest', { headers })).json();
          if (latest.value === 107) {
            applied = true;
            break;
          }
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        assert.ok(applied);
        const retained = await (await fetch(urlForPoint + '/history', { headers })).json();
        assert.ok(retained.some(sample => sample.value === 100));
        assert.ok(retained.some(sample => sample.value === 107));
        const changes = await (await fetch(urlForPoint + '/binding/changes', { headers })).json();
        assert.equal(changes.length, 1);
        assert.equal(changes[0].previousAddress, 'holdingRegister:0');
        assert.equal(changes[0].address, 'holdingRegister:7');
        await verifyProtocolBindingImport(url, headers, points[0], 'modbus', 'holdingRegister:7', 'holdingRegister:8');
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
