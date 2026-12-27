import { once } from 'node:events';
import { createServer } from 'node:net';

/** 回傳關閉函式：和設備斷電一樣直接中斷所有連線，不等後端先斷開（採集期間後端會保持連線）。 */
export function shutdownOf(server) {
  const sockets = new Set();
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  return () => new Promise((resolve) => {
    server.close(resolve);
    for (const socket of sockets) socket.destroy();
  });
}

/**
 * 行程內的 Modbus TCP 從站，回應讀取（功能碼 1–4）與單一寫入（5、6）。
 * behavior(unit, address, code, attempt) 回傳該位址的值（位元位址為 0／1）、{ exception: 碼 } 讓設備回應例外，
 * { delay: 毫秒, value } 延後回應，或 'silent' 接受連線但不回應；code 是讀取的功能碼，
 * attempt 是同一條連線上第幾個讀取請求（自 1 起算，逾時重送算在同一條連線）。寫入時呼叫 onWrite({ unit, function, address, value })。
 */
export async function startSlave(behavior, onWrite = () => {}) {
  const requests = [];
  let connections = 0;
  const server = createServer((socket) => {
    socket.on('error', () => socket.destroy());
    const connection = ++connections;
    let input = Buffer.alloc(0);
    let attempt = 0;
    socket.on('data', (chunk) => {
      input = Buffer.concat([input, chunk]);
      while (input.length >= 7 && input.length >= 6 + input.readUInt16BE(4)) {
        const length = 6 + input.readUInt16BE(4);
        const frame = input.subarray(0, length);
        input = input.subarray(length);
        const unit = frame[6];
        const address = frame.readUInt16BE(8);
        const code = frame[7];
        if (code === 5 || code === 6) {
          const raw = frame.readUInt16BE(10);
          onWrite({ unit, function: code, address, value: code === 5 ? Number(raw === 0xff00) : raw });
          socket.write(frame);
          continue;
        }
        const count = frame.readUInt16BE(10);
        requests.push({ unit, address, count, connection, at: Date.now() });
        attempt++;
        let delay = 0;
        // 多個暫存器時逐一詢問；任何一個要求例外或不回應，整個請求就是例外或不回應（與真實設備相同）
        const words = [];
        let outcome;
        for (let index = 0; index < count; index++) {
          let result = behavior(unit, address + index, code, attempt);
          if (typeof result === 'object' && 'delay' in result) ({ delay, value: result } = result);
          if (result === 'silent' || typeof result === 'object') {
            outcome = result;
            break;
          }
          words.push(result);
        }
        if (outcome === 'silent') continue;
        if (outcome) {
          const reply = Buffer.alloc(9);
          frame.copy(reply, 0, 0, 7);
          reply.writeUInt16BE(3, 4);
          reply[7] = frame[7] | 0x80;
          reply[8] = outcome.exception;
          socket.write(reply);
          continue;
        }
        const bits = code === 1 || code === 2;
        const data = Buffer.alloc(bits ? Math.ceil(words.length / 8) : words.length * 2);
        words.forEach((word, index) => {
          if (!bits) data.writeUInt16BE(word, index * 2);
          else if (word) data[index >> 3] |= 1 << (index & 7);
        });
        const reply = Buffer.alloc(9 + data.length);
        frame.copy(reply, 0, 0, 7);
        reply.writeUInt16BE(3 + data.length, 4);
        reply[7] = code;
        reply[8] = data.length;
        data.copy(reply, 9);
        if (delay) setTimeout(() => socket.destroyed || socket.write(reply), delay);
        else socket.write(reply);
      }
    });
  });
  const close = shutdownOf(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    port: server.address().port,
    requests,
    close,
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

/** 系統會把已關閉從站的埠再分配出來；先前情境留下的連線讓出位址並停用，才不會撞上「同一位址不可重複」。 */
export function releaseEndpoint(client, port) {
  return client.query(`UPDATE scada_modbus_connections SET enabled = false, host = id || '.invalid'
    WHERE host = '127.0.0.1' AND port = $1`, [port]);
}

export async function addConnection(client, port, timeoutMs = 300) {
  await releaseEndpoint(client, port);
  const { rows: [link] } = await client.query(`
    INSERT INTO scada_modbus_connections (id, transport, host, port, timeout_ms, retries)
    VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', $1, $2, 0) RETURNING id`, [port, timeoutMs]);
  return link.id;
}

/** 在連線下新增一個模組與其 Holding Register 點位（預設啟用；enabled 為 false 時是尚未被點位使用的位址）。 */
export async function addModule(client, connectionId, unit, name, addresses, enabled = true) {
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
        INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, $4) RETURNING id
      )
      INSERT INTO scada_modbus_points (point_id, area, address)
      SELECT id, 'holdingRegister', $3 FROM point RETURNING point_id`, [module.id, `${name} ${address}`, address, enabled]);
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
