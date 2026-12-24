import { addConnection, addModule, sleep, startSlave, waitFor } from './modbus-slave.mjs';

/** 規格 communication-connections「一條連線沒有回應」：不回應的設備不延遲其他連線的讀值。 */
export async function verifySamplingIsolation(client) {
  let value = 1;
  const healthy = await startSlave(() => value);
  const silent = await startSlave(() => 'silent');
  const connections = [];
  try {
    connections.push(await addConnection(client, healthy.port, 1000), await addConnection(client, silent.port, 2000));
    // 每個位址 2 秒逾時，逐一讀完要 16 秒
    const dead = await addModule(client, connections[1], 1, '不回應模組', [0, 1, 2, 3, 4, 5, 6, 7]);
    const live = await addModule(client, connections[0], 1, '正常回應模組', [0]);
    const latest = async () => (await client.query(
      'SELECT value FROM scada_point_samples WHERE point_id = $1 ORDER BY sampled_at DESC LIMIT 1', [live.points[0]])).rows[0]?.value;
    await waitFor(async () => await latest() === 1, '正常連線的第一筆讀值', 300);
    await waitFor(async () => silent.requests.length > 0, '不回應的連線開始讀取', 300);
    for (value = 2; value <= 6; value++) {
      await waitFor(async () => await latest() === value, '正常連線的讀值 5 秒內更新', 50);
      await sleep(300);
    }
    console.log('PASS: sampling-isolation / a silent device does not delay readings of other connections');

    await waitFor(async () => (await client.query(
      "SELECT count(DISTINCT point_id)::int AS total FROM scada_point_samples WHERE point_id = ANY($1::uuid[]) AND quality = 'communicationLost'",
      [dead.points])).rows[0].total === dead.points.length, '不回應的位址標示通訊中斷', 700);
    console.log('PASS: sampling-isolation / silent addresses are still marked as communication lost');
  } finally {
    // 停用後就不再採集，不影響後面的情境
    await client.query('UPDATE scada_modbus_connections SET enabled = false WHERE id = ANY($1::uuid[])', [connections]);
    healthy.close();
    silent.close();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'sampling-isolation',
  order: 247,
  run: ({ client }) => verifySamplingIsolation(client),
};
