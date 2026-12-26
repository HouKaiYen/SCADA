import assert from 'node:assert/strict';
import { energyContext } from './energy-context.mjs';

const rule = 'management-reports';

// 規格 management-reports：期間、警報統計、項目選擇與權限。用量、數值與運轉時數的一致性見
// energy-history、point-history 與 reliability-equipment。
async function verifyReports({ client, url, administrator }) {
  const { send, status, read, createUser, enableSubsystem, cleanup } =
    await energyContext(client, url, administrator);
  const addAlarm = (raised, { subsystem = 'hvac', level = '一般', text = '溫度過高', minutes } = {}) =>
    client.query(
      `INSERT INTO scada_alarm_events (id, rule_name, rule_category, raised_at, recovered_at, acknowledged_at,
         level, subsystem_id, subsystem_name, equipment_name, alarm_text, priority, triggered_point_ids, incomplete)
       VALUES (gen_random_uuid(), $1, $2, $3::timestamptz, $3::timestamptz,
         $3::timestamptz + $4 * interval '1 minute', $5, $2, $6, 'AHU-01', $7, 3, '{}', false)`,
      [rule, subsystem, raised, minutes ?? null, level, subsystem === 'hvac' ? '空調' : '消防', text],
    );
  try {
    await enableSubsystem('hvac');
    await enableSubsystem('fire');
    // 台北時間 2024/5/10 的第一刻與最後一刻計入，前後一天不計
    await addAlarm('2024-05-09T15:59:59Z', { text: '前一天' });
    await addAlarm('2024-05-09T16:00:00Z', { minutes: 4 });
    await addAlarm('2024-05-10T04:00:00Z', { minutes: 8, level: '重大' });
    await addAlarm('2024-05-10T15:59:59Z', { subsystem: 'fire', text: '火警', level: null });
    await addAlarm('2024-05-10T16:00:00Z', { text: '後一天' });

    const path = '/api/reports/day/2024-05-10';
    const report = await read(path);
    assert.deepEqual([report.from, report.to, report.asOf, report.subsystems], ['2024-05-10', '2024-05-10', null, null]);
    assert.deepEqual([report.alarms.total, report.alarms.unacknowledged, report.alarms.averageAckMinutes], [3, 1, 6]);
    assert.deepEqual(report.alarms.levels.map(({ level, count }) => [level, count]), [['重大', 1], ['一般', 2], ['提示', 0]]);
    assert.deepEqual(report.alarms.subsystems.map(({ id, name, count }) => [id, name, count]),
      [['hvac', '空調', 2], ['fire', '消防', 1]]);
    assert.deepEqual(report.alarms.top.map(({ name, equipmentName, count }) => [name, equipmentName, count]),
      [['溫度過高', 'AHU-01', 2], ['火警', 'AHU-01', 1]]);
    const history = await read('/api/alarms?state=all&from=2024-05-09T16:00:00Z&to=2024-05-10T15:59:59.999Z');
    assert.equal(report.alarms.total, history.length, '與警報歷史的同一期間相同');
    assert.equal((await read('/api/reports/month/2024-05-31?include=alarms')).alarms.total, 5);
    console.log('PASS: reports / 警報統計以案場日期計算，並與警報歷史一致');

    for (let index = 0; index < 12; index += 1) await addAlarm('2024-06-01T04:00:00Z', { text: `警報 ${index}` });
    assert.equal((await read('/api/reports/month/2024-06-01?include=alarms')).alarms.top.length, 10);

    const now = await read('/api/reports/year/' + new Date().toISOString().slice(0, 10));
    assert.equal(now.asOf, now.generatedAt, '期間尚未結束時標示資料截至時間');
    const empty = await read('/api/reports/day/2024-01-05');
    assert.deepEqual([empty.alarms.total, empty.alarms.averageAckMinutes, empty.alarms.top], [0, null, []]);
    assert.ok(empty.usage.every(({ meters }) => meters.every(({ usage }) => usage === null)), '沒有資料不顯示為 0');
    for (const wrong of ['week/2024-05-10', 'day/2099-01-01', 'day/yesterday', 'day/2024-05-10?include=other'])
      await status(400, await send('GET', '/api/reports/' + wrong));

    const viewer = await createUser('reports-viewer', [{ id: 'fire', actions: ['view'] }]);
    const limited = await read(path, viewer);
    assert.deepEqual([limited.subsystems, limited.usage, limited.alarms.total], [['fire'], null, 1]);
    assert.deepEqual(limited.alarms.top.map(({ name }) => name), ['火警'], '不含無權的警報');
    await status(401, await send('GET', path, undefined, ''));
    console.log('PASS: reports / 項目、期間、尚未結束的標示與子系統範圍');
  } finally {
    await client.query('DELETE FROM scada_alarm_events WHERE rule_name = $1', [rule]);
    await cleanup();
  }
}

export const scenario = {
  name: 'reports',
  order: 9545,
  run: verifyReports,
};
