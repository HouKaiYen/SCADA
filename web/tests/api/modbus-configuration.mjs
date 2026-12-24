import assert from 'node:assert/strict';

export async function verifyModbusConfiguration(client) {
  await client.query('BEGIN');
  try {
    const { rows: [links] } = await client.query(`
      WITH tcp AS (
        INSERT INTO scada_modbus_connections (id, transport, host, port)
        VALUES (gen_random_uuid(), 'tcp', '192.0.2.10', 502) RETURNING id
      ), rtu AS (
        INSERT INTO scada_modbus_connections
          (id, transport, serial_port, baud_rate, data_bits, parity, stop_bits)
        VALUES (gen_random_uuid(), 'rtu', 'COM7', 19200, 8, 'even', 1) RETURNING id
      )
      SELECT tcp.id AS tcp, rtu.id AS rtu FROM tcp, rtu
    `);

    for (const [connection, transport, unit] of [
      [links.tcp, 'tcp', 1], [links.tcp, 'tcp', 2], [links.rtu, 'rtu', 1], [links.rtu, 'rtu', 247],
    ]) {
      await client.query(`
        WITH device AS (
          INSERT INTO scada_devices (category_code, name, protocol)
          VALUES ('power', 'Meter', 'modbus') RETURNING id
        ), settings AS (
          INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id)
          SELECT id, $1, $2, $3 FROM device
        ), point AS (
          INSERT INTO scada_points (device_id, name)
          SELECT id, 'Meter reading' FROM device RETURNING id
        )
        INSERT INTO scada_modbus_points (point_id, area, address)
        SELECT id, 'holdingRegister', 0 FROM point
      `, [connection, transport, unit]);
    }

    const { rows } = await client.query(`
      SELECT connection.transport, device.unit_id, point.area, point.address
      FROM scada_modbus_connections connection
      JOIN scada_modbus_devices device ON device.connection_id = connection.id
      JOIN scada_points equipment_point ON equipment_point.device_id = device.device_id
      JOIN scada_modbus_points point ON point.point_id = equipment_point.id
      WHERE connection.id IN ($1, $2)
      ORDER BY connection.transport, device.unit_id
    `, [links.tcp, links.rtu]);
    assert.deepEqual(rows.map(({ transport, unit_id, area, address }) => [transport, unit_id, area, address]), [
      ['rtu', 1, 'holdingRegister', 0], ['rtu', 247, 'holdingRegister', 0],
      ['tcp', 1, 'holdingRegister', 0], ['tcp', 2, 'holdingRegister', 0],
    ]);

    await client.query('SAVEPOINT invalid_unit');
    await assert.rejects(
      client.query("UPDATE scada_modbus_devices SET unit_id = 0 WHERE transport = 'rtu'"),
      { code: '23514' },
    );
    await client.query('ROLLBACK TO SAVEPOINT invalid_unit');

    await assert.rejects(
      client.query("UPDATE scada_modbus_points SET address = 65536"),
      { code: '23514' },
    );
    console.log('PASS: point-management / shared Modbus connections, Unit IDs and point mappings');
  } finally {
    await client.query('ROLLBACK');
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'modbus-configuration',
  order: 270,
  run: async ({ client }) => {
    await verifyModbusConfiguration(client);
  },
};
