import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sleep } from './energy-context.mjs';

// 規格 windows-deployment：資料庫短暫中斷時服務繼續執行，恢復後自動繼續採集。
async function verifyDatabaseOutage({ client, url, administrator }) {
  const headers = { Cookie: administrator };
  const point = randomUUID();
  const { rows: [device] } = await client.query(
    `INSERT INTO scada_devices (category_code, name, protocol) VALUES ('ventilation', '斷線模擬', 'simulation') RETURNING id`);
  const address = 'outage-' + point;
  // 值沒有變動時不會重寫取樣，因此每次都換一個新值來確認有在採集
  const sampled = async (value, label) => {
    assert.equal((await fetch(`${url}/api/simulator/${address}`, {
      method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ value }),
    })).status, 204);
    for (let attempt = 0; attempt < 60; attempt++) {
      const response = await fetch(`${url}/api/points/${point}/latest`, { headers });
      if (response.status === 200 && (await response.json()).value === value) return;
      await sleep(250);
    }
    assert.fail('逾時：' + label);
  };
  try {
    await client.query('INSERT INTO scada_points (id, device_id, name, enabled) VALUES ($1, $2, $3, true)', [point, device.id, '斷線點位']);
    await client.query('INSERT INTO scada_point_bindings (point_id, address) VALUES ($1, $2)', [point, address]);
    await sampled(1, '中斷前要採集');

    // 持續切斷伺服器與資料庫的連線；每個背景工作至少會遇到一次
    const end = Date.now() + 8000;
    while (Date.now() < end) {
      await client.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity
        WHERE datname = current_database() AND pid <> pg_backend_pid()`);
      await sleep(10);
    }

    await sleep(1000);
    assert.equal((await fetch(url + '/api/health')).status, 200, '服務不可因資料庫中斷而停止');
    await sampled(2, '恢復後要繼續採集');
    console.log('PASS: windows-deployment / 資料庫短暫中斷');
  } finally {
    await client.query('UPDATE scada_points SET enabled = false WHERE id = $1', [point]);
  }
}

export const scenario = { name: 'database-outage', order: 9530, run: verifyDatabaseOutage };
