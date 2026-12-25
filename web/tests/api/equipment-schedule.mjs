import assert from 'node:assert/strict';
import { entry, nextMinute, siteTime } from './schedule-fixtures.mjs';

const pointId = '5c4ed01e-0000-4000-8000-000000000001';

async function prepareSchedulePoint(database) {
  await database.query(`
    WITH device AS (
      INSERT INTO scada_devices(category_code, name, protocol)
      VALUES ('ventilation', 'Schedule simulator', 'simulation') RETURNING id
    ), point AS (
      INSERT INTO scada_points(id, device_id, name, enabled)
      SELECT $1, id, 'Scheduled speed', true FROM device RETURNING id
    )
    INSERT INTO scada_point_bindings(point_id, address) SELECT id, 'schedule-test-speed' FROM point`, [pointId]);
}

// 由排程 API 建立：停機期間錯過的單次排程，以及重新啟動後才到時間的單次、每週與假日例外排程
async function prepareEquipmentSchedules({ url, administrator, shared }) {
  const send = (method, path, body) => fetch(url + path, {
    method, headers: { 'Content-Type': 'application/json', Cookie: administrator }, body: JSON.stringify(body),
  });
  const missedAt = nextMinute(15000);
  const dueAt = new Date(missedAt.getTime() + 60000);
  const due = siteTime(dueAt);
  const create = async (name, at, repeat, value) => {
    const id = crypto.randomUUID();
    const path = '/api/control/schedules/' + id;
    const definition = {
      name, ...repeat, holidays: repeat.holidays ?? [], targets: [{ kind: 'control', pointId }],
      entries: [entry(siteTime(at).time, { target: 0, op: 'set', value })],
    };
    assert.equal((await send('PUT', path + '/draft', { revision: 0, definition })).status, 200, name);
    assert.equal((await send('POST', path + '/revisions?revision=1')).status, 201, name);
    assert.equal((await send('PATCH', path + '?revision=2', { enabled: true })).status, 200, name);
    return id;
  };
  const once = date => ({ mode: 'once', date });
  const weekly = { mode: 'weekly', days: [due.day] };
  shared.schedules = {
    once: await create('BDD 單次', dueAt, once(due.date), 10),
    weekly: await create('BDD 每週', dueAt, weekly, 10),
    missed: await create('BDD 停機錯過', missedAt, once(siteTime(missedAt).date), 30),
    holiday: await create('BDD 假日例外', dueAt, { ...weekly, holidays: [due.date] }, 40),
  };
  shared.missedAt = missedAt;
  // 已移除的設定檔排程：保留設定也不得執行
  const key = 'EquipmentControl__Schedules__bdd-legacy__';
  return {
    [key + 'Enabled']: 'true',
    [key + 'PointId']: pointId,
    [key + 'FirstAt']: dueAt.toISOString().slice(0, 19) + '+00:00',
    [key + 'Value']: '50',
  };
}

async function verifyEquipmentSchedules(database, { schedules }) {
  const names = Object.fromEntries(Object.entries(schedules).map(([name, id]) => [id, name]));
  let rows = [];
  for (let attempt = 0; attempt < 1500; attempt++) {
    ({ rows } = await database.query(`
      SELECT run."ScheduleId", run."PointId", run."Kind", run."Outcome", audit."Source", audit."Feedback"
      FROM scada_equipment_schedule_runs run
      LEFT JOIN scada_equipment_control_audit audit ON audit."Id" = run."CommandId"
      WHERE run."ScheduleId" = ANY($1::uuid[])`, [Object.values(schedules)]));
    if (rows.length === 4 && rows.filter(row => row.Feedback === 'confirmed').length === 2) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(rows.every(row => row.PointId === pointId && row.Kind === 'control'));
  assert.deepEqual(Object.fromEntries(rows.map(row => [names[row.ScheduleId], [row.Outcome, row.Source, row.Feedback]])), {
    holiday: ['holiday', null, null],
    missed: ['missed', null, null],
    once: ['submitted', 'Schedule', 'confirmed'],
    weekly: ['submitted', 'Schedule', 'confirmed'],
  });
  // 停機錯過的時間點寫入一筆「錯過執行」紀錄，不送出命令
  const { rows: skipped } = await database.query(
    'SELECT "Outcome", "Reason", "SourceName" FROM scada_equipment_control_audit WHERE "ScheduleId" = $1',
    [schedules.missed]);
  assert.deepEqual(skipped, [{ Outcome: 'skipped', Reason: 'missed', SourceName: 'BDD 停機錯過' }]);
  const { rows: legacy } = await database.query(
    `SELECT 1 FROM scada_equipment_control_audit WHERE "PointId" = $1 AND ("Actor" = 'bdd-legacy' OR "Value" = 50)`,
    [pointId]);
  assert.deepEqual(legacy, [], '設定檔排程不執行');
  console.log('PASS: equipment-control / one-off and weekly schedules, holiday and missed audit');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = [
  {
    name: 'equipment-schedule-point',
    order: 9000,
    settings: { [`EquipmentControl__Points__${pointId}__Writable`]: 'true' },
    run: async ({ client }) => { await prepareSchedulePoint(client); },
  },
  {
    name: 'equipment-schedule',
    seconds: 150, // 等待真正的排程時間到，含停機錯過的一分鐘
    order: 10,
    phase: 'afterRestart',
    settings: prepareEquipmentSchedules,
    whileStopped: async ({ shared }) => {
      const wait = shared.missedAt.getTime() + 1000 - Date.now();
      await new Promise(resolve => setTimeout(resolve, Math.max(wait, 0)));
    },
    run: async ({ client, shared }) => { await verifyEquipmentSchedules(client, shared); },
  },
];
