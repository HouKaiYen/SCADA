import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { energyContext, sleep } from './energy-context.mjs';

// 規格 trial-renewal：任何角色的有效登入都可再次啟用試用，訪客不可；仍在試用時拒絕（以縮短的試用時間執行）。
async function verifyTrialRenewal({ client, url, signInAdministrator }) {
  const administrator = await signInAdministrator();
  const { send, status, ok, read, createUser, cleanup } = await energyContext(client, url, administrator);
  const until = async (check, label) => {
    for (let attempt = 0; attempt < 120; attempt++) {
      if (await check()) return;
      await sleep(500);
    }
    assert.fail('逾時：' + label);
  };
  const run = () => read('/api/run-status');
  const ended = () => until(async () => !(await run()).running, '試用時間要結束');
  const renew = (cookie) => send('POST', '/api/trials', undefined, cookie);
  const point = randomUUID();
  const address = 'renew-' + point;
  const username = 'viewer-' + point.slice(0, 8);
  // 單獨執行時試用才剛開始，先等結束再建立點位，停止期間才不會有讀值
  await ended();
  const { rows: [device] } = await client.query(
    `INSERT INTO scada_devices (category_code, name, protocol) VALUES ('ventilation', '再次啟用模擬', 'simulation') RETURNING id`);
  try {
    await client.query('INSERT INTO scada_points (id, device_id, name, enabled) VALUES ($1, $2, $3, true)', [point, device.id, '再次啟用點位']);
    await client.query('INSERT INTO scada_point_bindings (point_id, address) VALUES ($1, $2)', [point, address]);
    await status(204, await send('PUT', '/api/simulator/' + address, { value: 1 }));
    // 唯讀角色
    const viewer = await createUser(username, [{ id: 'energy', actions: ['view'] }]);

    await status(401, await renew(''));
    assert.equal((await run()).running, false, '訪客不可恢復監控');

    // 停止期間仍會留下一筆「停用、沒有數值」的紀錄，只有品質正常的數值才算恢復採集
    const latest = async () => {
      const response = await send('GET', `/api/points/${point}/latest`);
      return response.status === 200 ? response.json() : null;
    };
    await until(latest, '停止期間點位要標示為停用');
    const stopped = await latest();
    assert.deepEqual([stopped.quality, stopped.value], ['disabled', null]);
    const renewed = await ok(await renew(viewer), 201);
    assert.equal(renewed.running, true);
    assert.ok(renewed.trialSeconds > 0, JSON.stringify(renewed));
    await until(async () => {
      const sample = await latest();
      return sample?.quality === 'good' && sample.value === 1;
    }, '再次啟用後要恢復採集');
    const refused = await ok(await renew(viewer), 409);
    assert.match(refused.detail, /試用/);
    const { rows: [audit] } = await client.query(
      `SELECT actor FROM scada_audit_events WHERE operation = 'licensing.trial-renew' AND status_code = 201
       ORDER BY occurred_at DESC LIMIT 1`);
    assert.equal(audit.actor, username);
    console.log('PASS: trial-renewal / 值班人員啟用、訪客被拒、試用中拒絕');

    await ended();
    const both = await Promise.all([renew(viewer), renew(administrator)]);
    assert.deepEqual(both.map(response => response.status).sort(), [201, 409]);
    assert.equal((await run()).running, true);
    console.log('PASS: trial-renewal / 兩人同時啟用與第二次以後');
  } finally {
    await client.query('DELETE FROM scada_point_samples WHERE point_id = $1', [point]);
    await client.query('DELETE FROM scada_point_bindings WHERE point_id = $1', [point]);
    await client.query('DELETE FROM scada_points WHERE id = $1', [point]);
    await client.query('DELETE FROM scada_devices WHERE id = $1', [device.id]);
    await cleanup();
  }
}

export const scenario = {
  name: 'trial-renewal',
  phase: 'trial',
  order: 2,
  seconds: 60,
  // 與 trial-mode 相同的值：分組後可能單獨執行
  settings: { Licensing__TrialMinutes: '0.3' },
  run: verifyTrialRenewal,
};
