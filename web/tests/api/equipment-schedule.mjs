import assert from 'node:assert/strict';
import pg from 'pg';

export async function prepareEquipmentSchedules() {
  const database = new pg.Client({ connectionTimeoutMillis: 5000 });
  await database.connect();
  try {
    const { rows: [point] } = await database.query(`
      WITH device AS (
        INSERT INTO scada_devices(category_code, name, protocol)
        VALUES ('ventilation', 'Schedule simulator', 'simulation') RETURNING id
      ), point AS (
        INSERT INTO scada_points(device_id, name, enabled)
        SELECT id, 'Scheduled speed', true FROM device RETURNING id
      )
      INSERT INTO scada_point_bindings(point_id, address)
      SELECT id, 'schedule-test-speed' FROM point RETURNING point_id
    `);
    const pointId = point.point_id;
    const format = date => date.toISOString().slice(0, 19) + '+00:00';
    // 須晚於伺服器重新啟動完成，否則會正確地判定為錯過；電腦忙碌時啟動可能超過 10 秒
    const due = new Date(Date.now() + 25000);
    const missed = new Date(Date.now() - 60000);
    const settings = { [`EquipmentControl__Points__${pointId}__Writable`]: 'true' };
    for (const [name, firstAt, value] of [
      ['bdd-once', due, 10],
      ['bdd-weekly', due, 10],
      ['bdd-missed', missed, 30],
      ['bdd-holiday', due, 40],
    ]) {
      const key = 'EquipmentControl__Schedules__' + name + '__';
      settings[key + 'Enabled'] = 'true';
      settings[key + 'PointId'] = pointId;
      settings[key + 'FirstAt'] = format(firstAt);
      settings[key + 'Value'] = String(value);
      settings[key + 'Weekly'] = String(name === 'bdd-weekly' || name === 'bdd-holiday');
      if (name === 'bdd-holiday') settings[key + 'Holidays__0'] = due.toISOString().slice(0, 10);
    }
    return settings;
  } finally {
    await database.end();
  }
}

export async function verifyEquipmentSchedules(database) {
  let rows = [];
  for (let attempt = 0; attempt < 400; attempt++) {
    ({ rows } = await database.query(`
      SELECT run."ScheduleId", run."Outcome", audit."Source", audit."Feedback"
      FROM scada_equipment_schedule_runs run
      LEFT JOIN scada_equipment_control_audit audit ON audit."Id" = run."CommandId"
      WHERE run."ScheduleId" IN ('bdd-holiday', 'bdd-missed', 'bdd-once', 'bdd-weekly')
      ORDER BY run."ScheduleId"
    `));
    if (rows.length === 4 && rows.filter(row => row.Feedback === 'confirmed').length === 2) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.deepEqual(rows, [
    { ScheduleId: 'bdd-holiday', Outcome: 'holiday', Source: null, Feedback: null },
    { ScheduleId: 'bdd-missed', Outcome: 'missed', Source: null, Feedback: null },
    { ScheduleId: 'bdd-once', Outcome: 'submitted', Source: 'Schedule', Feedback: 'confirmed' },
    { ScheduleId: 'bdd-weekly', Outcome: 'submitted', Source: 'Schedule', Feedback: 'confirmed' },
  ]);
  // 停機錯過的時間點寫入一筆「錯過執行」紀錄，不送出命令
  const { rows: skipped } = await database.query(`
    SELECT "Outcome", "Reason" FROM scada_equipment_control_audit WHERE "Actor" = 'bdd-missed'`);
  assert.deepEqual(skipped, [{ Outcome: 'skipped', Reason: 'missed' }]);
  console.log('PASS: equipment-control / one-off and weekly schedules, holiday and missed audit');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'equipment-schedule',
  order: 10,
  phase: 'afterRestart',
  settings: prepareEquipmentSchedules,
  run: async ({ client }) => {
    await verifyEquipmentSchedules(client);
  },
};
