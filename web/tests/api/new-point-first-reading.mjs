import assert from 'node:assert/strict';
import { energyContext, sleep } from './energy-context.mjs';
import { addConnection, addModule, startSlave, waitFor } from './modbus-slave.mjs';

// 規格：新增點位後要等來源位址讀過才有第一筆讀值；採集正在等其他連線時新增，不可先記一筆通訊中斷。
async function verifyFirstReading(client, url, administrator) {
  const { send, ok, addEquipment, cleanup } = await energyContext(client, url, administrator);
  const live = await startSlave(() => 7);
  const silent = await startSlave(() => 'silent');
  const connections = [];
  try {
    // 不回應的連線讓每一輪採集都要等待逾時
    connections.push(await addConnection(client, silent.port, 900));
    await addModule(client, connections[0], 1, 'NP 不回應', [0]);
    connections.push(await addConnection(client, live.port, 500));
    const addresses = [...Array(8).keys()];
    const module = await addModule(client, connections[1], 1, 'NP 正常', addresses, false);
    const added = [];
    for (const address of addresses) {
      const equipment = await addEquipment(`NP 設備 ${address}`);
      const id = crypto.randomUUID();
      await ok(await send('PUT', `/api/equipment/${equipment}/points`, { revision: 0, runPointId: null, cardRows: [],
        points: [{ id, name: '讀值', addressId: module.points[address], decode: { mode: 'registers', format: 'uint16' } }] }));
      added.push(id);
      await sleep(370);
    }
    const first = async () => (await client.query(`SELECT DISTINCT ON (point_id) point_id, value, quality
      FROM scada_point_samples WHERE point_id = ANY($1::uuid[]) ORDER BY point_id, sampled_at`, [added])).rows;
    await waitFor(async () => (await first()).length === added.length, '每個新點位都應有讀值');
    assert.deepEqual((await first()).map(row => [row.value, row.quality]), added.map(() => [7, 'good']));
    console.log('PASS: 採集等待其他連線時新增點位，第一筆就是實際讀值');
  } finally {
    await client.query('UPDATE scada_modbus_connections SET enabled = false WHERE id = ANY($1::uuid[])', [connections]);
    await cleanup();
    await live.close?.();
    await silent.close?.();
  }
}

export const scenario = {
  name: 'new-point-first-reading',
  order: 405,
  run: ({ url, administrator, client }) => verifyFirstReading(client, url, administrator),
};
