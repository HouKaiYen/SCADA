import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { energyContext, sleep } from './energy-context.mjs';
import { plugLicensedDrive } from './licensing.mjs';

const point = randomUUID();

// 規格 access-and-licensing：試用滿 2 小時、試用結束後編輯設定、匯入授權後立即恢復（以縮短的試用時間執行）。
async function verifyTrial({ client, url, signInAdministrator }) {
  // 重新啟動後要重新登入
  const administrator = await signInAdministrator();
  const { send, status, ok, read, addEquipment, cleanup } = await energyContext(client, url, administrator);
  const until = async (check, label) => {
    for (let attempt = 0; attempt < 120; attempt++) {
      if (await check()) return;
      await sleep(500);
    }
    assert.fail('逾時：' + label);
  };
  const run = () => read('/api/run-status');
  const sampledAt = async () => (await read(`/api/points/${point}/latest`)).sampledAt;
  const command = async value => ok(await send('POST', `/api/points/${point}/commands`, { value }));
  const raised = async () => (await client.query(
    'SELECT count(*)::int AS total FROM scada_alarm_events WHERE rule_id = $1', [rule])).rows[0].total;
  const rule = randomUUID();
  const address = 'trial-' + point;
  const { rows: [device] } = await client.query(
    `INSERT INTO scada_devices (category_code, name, protocol) VALUES ('ventilation', '試用模擬', 'simulation') RETURNING id`);
  let unplug;
  try {
    await client.query('INSERT INTO scada_points (id, device_id, name, enabled) VALUES ($1, $2, $3, true)', [point, device.id, '試用點位']);
    await client.query('INSERT INTO scada_point_bindings (point_id, address) VALUES ($1, $2)', [point, address]);
    const simulate = value => send('PUT', '/api/simulator/' + address, { value });
    await status(204, await simulate(0));

    // 試用期間照常採集與控制
    const trial = await run();
    assert.equal(trial.running, true);
    assert.ok(trial.trialSeconds > 0 && trial.trialSeconds <= 30, JSON.stringify(trial));
    await until(async () => (await send('GET', `/api/points/${point}/latest`)).status === 200, '試用期間要採集');
    assert.equal((await command(0)).outcome, 'written');
    console.log('PASS: access-and-licensing / 試用期間正常採集與控制並顯示剩餘時間');

    await until(async () => !(await run()).running, '試用時間要結束');
    assert.equal((await run()).trialSeconds, 0);
    // 停止後畫面不可把最後的數值當成即時值
    await until(async () => (await read(`/api/points/${point}/latest`)).quality === 'disabled', '停止後要標示讀值已停用');
    const [stoppedAt, connections] = [await sampledAt(), await client.query('SELECT count(*)::int AS total FROM scada_alarm_events WHERE recovered_at IS NULL')];
    await client.query(`INSERT INTO scada_alarm_rules (id, name, category, priority) VALUES ($1, '試用警報', 'test', 3)`, [rule]);
    await client.query('INSERT INTO scada_alarm_sources (rule_id, point_id, active_value) VALUES ($1, $2, 1)', [rule, point]);
    await status(204, await simulate(1));
    await sleep(4000);
    assert.equal(await sampledAt(), stoppedAt, '試用結束後不可再採集');
    assert.equal(await raised(), 0);
    const { rows: [{ total }] } = await client.query('SELECT count(*)::int AS total FROM scada_alarm_events WHERE recovered_at IS NULL');
    assert.equal(total, connections.rows[0].total, '停止採集不可產生警報');
    const refused = await ok(await send('POST', `/api/points/${point}/commands`, { value: 0 }), 400);
    assert.match(refused.errors[''][0], /試用已結束/);
    console.log('PASS: access-and-licensing / 試用滿 2 小時');

    // 編輯、存版本與查看仍可使用
    const added = await addEquipment('試用後新增');
    assert.ok((await read('/api/equipment')).some(item => item.id === added));
    const version = await ok(await send('POST', '/api/config/versions', { name: '試用後', note: null }), 201);
    await status(204, await send('DELETE', `/api/config/versions/${version.id}`));
    console.log('PASS: access-and-licensing / 試用結束後編輯設定');

    // 點數不足的授權維持試用模式，足夠後立即恢復
    const { usedPoints } = await read('/api/licensing/status');
    if (usedPoints > 1) {
      unplug = await plugLicensedDrive(url, administrator, client, usedPoints - 1);
      const short = await read('/api/licensing/status');
      assert.deepEqual([short.trial, short.pointLimit, (await run()).running], [true, usedPoints - 1, false]);
      await unplug();
    }
    unplug = await plugLicensedDrive(url, administrator, client, usedPoints);
    const licensed = await run();
    assert.deepEqual([licensed.running, licensed.trialSeconds, licensed.graceSeconds], [true, null, null]);
    await until(async () => await sampledAt() !== stoppedAt, '授權後要恢復採集');
    await until(async () => await raised() === 1, '恢復後要判斷警報');
    assert.equal((await command(0)).outcome, 'written');
    console.log('PASS: access-and-licensing / 試用時建立的點數超過授權、授權後立即恢復');
  } finally {
    await unplug?.();
    await cleanup();
    await client.query('DELETE FROM scada_alarm_events WHERE rule_id = $1', [rule]);
    await client.query('DELETE FROM scada_alarm_rules WHERE id = $1', [rule]);
    await client.query('UPDATE scada_points SET enabled = false WHERE id = $1', [point]);
  }
}

export const scenario = {
  name: 'trial-mode',
  phase: 'trial',
  order: 1,
  settings: { Licensing__TrialMinutes: '0.3', [`EquipmentControl__Points__${point}__Writable`]: 'true' },
  run: verifyTrial,
};
