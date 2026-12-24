import { once } from 'node:events';
import { createServer } from 'node:net';

/**
 * 行程內的 Modbus TCP 從站，只回應 Read Holding Registers。
 * behavior(unit, address) 回傳暫存器值、{ exception: 碼 } 讓設備回應例外，或 'silent' 接受連線但不回應。
 */
export async function startSlave(behavior) {
  const requests = [];
  const server = createServer((socket) => {
    socket.on('error', () => socket.destroy());
    let input = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      input = Buffer.concat([input, chunk]);
      while (input.length >= 7 && input.length >= 6 + input.readUInt16BE(4)) {
        const length = 6 + input.readUInt16BE(4);
        const frame = input.subarray(0, length);
        input = input.subarray(length);
        const unit = frame[6];
        const address = frame.readUInt16BE(8);
        requests.push({ unit, address });
        const result = behavior(unit, address);
        if (result === 'silent') continue;
        if (typeof result === 'object') {
          const reply = Buffer.alloc(9);
          frame.copy(reply, 0, 0, 7);
          reply.writeUInt16BE(3, 4);
          reply[7] = frame[7] | 0x80;
          reply[8] = result.exception;
          socket.write(reply);
          continue;
        }
        const reply = Buffer.alloc(11);
        frame.copy(reply, 0, 0, 7);
        reply.writeUInt16BE(5, 4);
        reply[7] = 3;
        reply[8] = 2;
        reply.writeUInt16BE(result, 9);
        socket.write(reply);
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    port: server.address().port,
    requests,
    close: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); }),
  };
}

/** 取得一個沒有任何服務接聽的本機埠號。 */
export async function closedPort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

export async function addConnection(client, port, timeoutMs = 300) {
  const { rows: [link] } = await client.query(`
    INSERT INTO scada_modbus_connections (id, transport, host, port, timeout_ms, retries)
    VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', $1, $2, 0) RETURNING id`, [port, timeoutMs]);
  return link.id;
}

/** 在連線下新增一個模組與其啟用的 Holding Register 點位。 */
export async function addModule(client, connectionId, unit, name, addresses) {
  const { rows: [module] } = await client.query(`
    WITH device AS (
      INSERT INTO scada_devices (category_code, name, protocol)
      VALUES ('communication-module', $3, 'modbus') RETURNING id
    )
    INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id)
    SELECT id, $1, 'tcp', $2 FROM device RETURNING device_id AS id`, [connectionId, unit, name]);
  const points = [];
  for (const address of addresses) {
    const { rows: [point] } = await client.query(`
      WITH point AS (
        INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, true) RETURNING id
      )
      INSERT INTO scada_modbus_points (point_id, area, address)
      SELECT id, 'holdingRegister', $3 FROM point RETURNING point_id`, [module.id, `${name} ${address}`, address]);
    points.push(point.point_id);
  }
  return { id: module.id, points };
}

export const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** 反覆檢查直到成立或逾時。 */
export async function waitFor(check, description, attempts = 100) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const value = await check();
    if (value) return value;
    await sleep(100);
  }
  throw new Error(`逾時：${description}`);
}
