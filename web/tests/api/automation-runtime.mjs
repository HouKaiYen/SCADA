import assert from 'node:assert/strict';

const id = {
  temperature: 'a7a70000-0000-4000-8000-000000000001',
  setpoint: 'a7a70000-0000-4000-8000-000000000002',
  fire: 'a7a70000-0000-4000-8000-000000000003',
  fan: 'a7a70000-0000-4000-8000-000000000004',
};
const ruleName = 'BDD 超溫排風';
const alarmText = 'BDD 排風已啟動';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// 規格 automation-rules「觸發語意」「比較兩個點位」「連動產生警報」：以模擬設備驗證背景執行。
async function verifyAutomationRuntime(client, url, administrator) {
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const send = (method, path, body) => fetch(url + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const set = async (name, value) =>
    assert.equal((await send('PUT', '/api/simulator/automation-' + name, { value })).status, 204);
  async function until(check, message) {
    // 完整套件中採集一輪可能需要數秒
    for (let attempt = 0; attempt < 300; attempt++) {
      const result = await check();
      if (result) return result;
      await sleep(100);
    }
    return assert.fail(message);
  }

  const { rows: [device] } = await client.query(`
    INSERT INTO scada_devices(category_code, name, protocol)
    VALUES ('ventilation', 'Automation fixture', 'simulation') RETURNING id`);
  for (const [name, pointId] of Object.entries(id)) {
    await client.query('INSERT INTO scada_points(id, device_id, name, enabled) VALUES ($1, $2, $3, true)',
      [pointId, device.id, name]);
    await client.query('INSERT INTO scada_point_bindings(point_id, address) VALUES ($1, $2)',
      [pointId, 'automation-' + name]);
  }
  const equipment = crypto.randomUUID();
  await client.query(
    "INSERT INTO scada_equipment (id, name, subsystem_id, revision) VALUES ($1, '自動排風機', 'ventilation', 0)", [equipment]);
  await client.query(
    "INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit) VALUES ($1, $2, 0, '', '', '')",
    [id.fan, equipment]);

  await set('temperature', 25);
  await set('setpoint', 26);
  await set('fire', 0);
  const created = await send('POST', '/api/alarm-rules', {
    name: 'BDD 連動火警', priority: 1, category: 'fire', pagePath: null, sources: [{ pointId: id.fire, activeValue: 1 }],
  });
  assert.equal(created.status, 201);
  const group = (await created.json()).id;

  const node = (name, config) => ({ id: name, config, x: 0, y: 0 });
  const definition = {
    version: 2,
    nodes: [
      node('t', { kind: 'point', pointId: id.temperature }),
      node('s', { kind: 'point', pointId: id.setpoint }),
      node('over', { kind: 'compare', op: 'gt', value: null }),
      node('fire', { kind: 'alarm', source: 'group', id: group }),
      node('any', { kind: 'or' }),
      node('fan', { kind: 'action', pointId: id.fan, arming: false, onTrue: 1, onFalse: 0 }),
      node('alarm', { kind: 'notify', level: '重大', text: alarmText }),
    ],
    edges: [
      { from: 't', to: 'over', toPort: 'a' }, { from: 's', to: 'over', toPort: 'b' },
      { from: 'over', to: 'any' }, { from: 'fire', to: 'any' },
      { from: 'any', to: 'fan' }, { from: 'any', to: 'alarm' },
    ],
  };
  const rule = crypto.randomUUID();
  await client.query(`
    INSERT INTO scada_equipment_interlock_rules ("Id", "Revision", "RunVersion", "Enabled", "Name", "DefinitionJson")
    VALUES ($1, 1, 1, true, $2, $3)`, [rule, ruleName, JSON.stringify(definition)]);

  const status = async () => (await client.query(
    'SELECT "RuntimeStateJson" AS state FROM scada_equipment_interlock_rules WHERE "Id" = $1', [rule])).rows[0].state;
  const sent = async () => (await client.query(
    `SELECT "Value" AS value, "Feedback" AS feedback, "SourceName" AS name FROM scada_equipment_control_audit
     WHERE "Actor" = $1 AND "TargetKind" <> 'rule' ORDER BY "AcceptedAt"`, [rule])).rows;
  const values = async () => (await sent()).map(row => row.value);
  const alarms = async () => (await (await send('GET', '/api/alarms?state=active')).json())
    .filter(item => item.rule === ruleName && !item.recoveredAt);
  const lastSample = async (name, value) => (await client.query(
    'SELECT value FROM scada_point_samples WHERE point_id = $1 ORDER BY sampled_at DESC LIMIT 1',
    [id[name]])).rows[0]?.value === value;
  const result = async (nodeId, value) => (await status())?.results?.[nodeId] === value;

  await until(() => result('any', false), '規則沒有以目前結果作為起始狀態');
  assert.deepEqual(await sent(), [], '起始狀態不送出控制');

  await set('temperature', 27);
  await until(async () => (await sent()).some(row => row.feedback === 'confirmed'), '超過設定值沒有啟動排風');
  assert.deepEqual(await sent(), [{ value: 1, feedback: 'confirmed', name: ruleName }]);
  const [raised] = await until(async () => {
    const list = await alarms();
    return list.length === 1 && list;
  }, '沒有產生連動警報');
  assert.deepEqual([raised.alarmText, raised.level, raised.subsystemId], [alarmText, '重大', 'ventilation']);
  await sleep(1100);
  assert.deepEqual(await values(), [1], '結果不變不重送');

  await set('setpoint', 28);
  await until(async () => (await values()).length === 2 && (await alarms()).length === 0, '解除時沒有停止排風或恢復警報');
  assert.deepEqual(await values(), [1, 0]);
  console.log('PASS: automation-runtime / compare two points, on and release actions, automation alarm with its rule');

  // 任一輸入停用即為未知：維持目前狀態、不送出
  await set('setpoint', 26);
  await until(async () => (await values()).length === 3 && (await alarms()).length === 1, '沒有再次成立');
  await client.query('UPDATE scada_points SET enabled = false WHERE id = $1', [id.setpoint]);
  await until(async () => (await status())?.reason === '輸入資料不可用：setpoint', '沒有回報輸入不可用');
  await set('temperature', 20);
  await until(() => lastSample('temperature', 20), '沒有取樣');
  await sleep(1100);
  assert.deepEqual([(await values()).length, (await alarms()).length], [3, 1]);
  await client.query('UPDATE scada_points SET enabled = true WHERE id = $1', [id.setpoint]);
  await until(async () => (await values()).length === 4 && (await alarms()).length === 0, '資料恢復後沒有解除');
  assert.deepEqual(await values(), [1, 0, 1, 0]);
  console.log('PASS: automation-runtime / unknown inputs keep the state and send nothing');

  // 警報群組輸入
  await set('fire', 1);
  await until(async () => (await values()).length === 5, '火警群組沒有觸發');
  await set('fire', 0);
  await until(async () => (await values()).length === 6, '火警恢復沒有解除');

  // 停用時警報恢復且不送出解除動作；停用期間成立，啟用後不補送
  await set('temperature', 30);
  await until(async () => (await values()).length === 7 && (await alarms()).length === 1, '沒有成立');
  const toggle = enabled => client.query(
    `UPDATE scada_equipment_interlock_rules SET "Enabled" = $2, "RunVersion" = "RunVersion" + 1, "RuntimeStateJson" = NULL
     WHERE "Id" = $1`, [rule, enabled]);
  await toggle(false);
  await until(async () => (await alarms()).length === 0, '停用後連動警報沒有恢復');
  await toggle(true);
  await until(() => result('any', true), '啟用後沒有重新判斷');
  await sleep(1100);
  assert.deepEqual([(await values()).length, (await alarms()).length], [7, 0], '啟用時不補送');
  await set('temperature', 20);
  await until(async () => (await values()).length === 8, '啟用後的解除沒有執行');
  await toggle(false);
  // 停用期間條件成立：不控制，也不逐次寫入未執行紀錄
  const records = async () => (await client.query(
    'SELECT count(*)::int AS count FROM scada_equipment_control_audit WHERE "Actor" = $1', [rule])).rows[0].count;
  const before = await records();
  await set('temperature', 30);
  await until(() => lastSample('temperature', 30), '停用後沒有取樣');
  await sleep(1100);
  assert.equal(await records(), before, '停用期間不寫紀錄');
  await set('temperature', 20);
  // 節點圖規則引用的點位列入點位引用
  const uses = async pointId => (await (await send('GET', `/api/points/${pointId}/references`)).json()).references
    .filter(item => item.kind === 'interlock' && item.resourceId === rule).map(item => item.use);
  assert.deepEqual([await uses(id.temperature), await uses(id.fan)], [['condition'], ['action']]);
  console.log('PASS: automation-runtime / alarm group input, disabling and enabling without replay');
  await verifyOscillation();

  // 刪除發生中的連動規則：警報記錄復歸、歷史仍註明連動，警報規則一併刪除
  await toggle(true);
  await until(() => result('any', false), '啟用後沒有重新判斷');
  await set('temperature', 30);
  const [live] = await until(async () => {
    const list = await alarms();
    return list.length === 1 && list;
  }, '刪除前沒有連動警報');
  assert.equal((await send('DELETE', `/api/control/interlocks/${rule}?revision=1`)).status, 204);
  const past = (await (await send('GET', '/api/alarms?limit=1000')).json()).find(item => item.id === live.id);
  assert.ok(past?.recoveredAt, '刪除連動規則時記錄復歸');
  assert.equal(past.rule, ruleName);
  assert.equal(past.name, live.name);
  assert.equal((await client.query(
    'SELECT count(*)::int AS count FROM scada_alarm_rules WHERE automation_rule_id = $1', [rule])).rows[0].count, 0);
  console.log('PASS: automation-runtime / deleting an active rule recovers its alarm and keeps the history');

  // 1 分鐘內第 11 次執行：暫停規則並發出系統警報，重新啟用後警報恢復
  async function verifyOscillation() {
    const noisy = crypto.randomUUID();
    const noisyName = 'BDD 震盪';
    // 震盪要求 1 分鐘內變化 11 次，不能受採集週期影響：用沒有通訊位址的點位直接寫入取樣
    const flag = crypto.randomUUID();
    await client.query("INSERT INTO scada_points(id, device_id, name, enabled) VALUES ($1, $2, 'flag', true)",
      [flag, device.id]);
    const write = value => client.query(
      "INSERT INTO scada_point_samples(point_id, sampled_at, value, quality) VALUES ($1, clock_timestamp(), $2, 'good')",
      [flag, value]);
    await write(0);
    await client.query(`
      INSERT INTO scada_equipment_interlock_rules ("Id", "Revision", "RunVersion", "Enabled", "Name", "DefinitionJson")
      VALUES ($1, 1, 1, true, $2, $3)`, [noisy, noisyName, JSON.stringify({
      version: 2,
      nodes: [
        node('t', { kind: 'point', pointId: flag }),
        node('on', { kind: 'compare', op: 'gt', value: 0 }),
        node('log', { kind: 'notify', level: null, text: '震盪' }),
      ],
      edges: [{ from: 't', to: 'on' }, { from: 'on', to: 'log' }],
    })]);
    const row = async () => (await client.query(`SELECT "Enabled" AS enabled, "PausedReason" AS reason, "Revision" AS revision,
      "RuntimeStateJson" AS state FROM scada_equipment_interlock_rules WHERE "Id" = $1`, [noisy])).rows[0];
    const paused = async () => (await (await send('GET', '/api/alarms?state=active')).json())
      .filter(item => item.rule === noisyName && !item.recoveredAt);
    await until(async () => (await row()).state?.results?.on === false, '沒有起始狀態');
    for (let change = 1; change <= 11; change++) {
      const high = change % 2 === 1;
      await write(high ? 1 : 0);
      // 狀態先寫入、暫停在後：第 11 次要等到停用
      await until(async () => {
        const current = await row();
        return change <= 10 ? current.state?.results?.on === high : !current.enabled;
      }, '沒有判斷第 ' + change + ' 次變化');
      assert.equal((await row()).enabled, change <= 10, '第 ' + change + ' 次');
    }
    const stopped = await row();
    assert.deepEqual([stopped.reason, stopped.revision], ['1 分鐘內執行超過 10 次，已自動暫停', 2]);
    const [alarm] = await until(async () => {
      const list = await paused();
      return list.length === 1 && list;
    }, '沒有暫停警報');
    assert.equal(alarm.alarmText, '連動規則暫停：' + noisyName);
    await sleep(1100);
    assert.equal((await paused()).length, 1, '暫停期間警報保留');

    await client.query(`UPDATE scada_equipment_interlock_rules SET "Enabled" = true, "PausedReason" = NULL,
      "RunVersion" = "RunVersion" + 1 WHERE "Id" = $1`, [noisy]);
    await until(async () => (await paused()).length === 0, '重新啟用後暫停警報沒有恢復');
    await client.query('UPDATE scada_equipment_interlock_rules SET "Enabled" = false WHERE "Id" = $1', [noisy]);
    console.log('PASS: automation-runtime / the eleventh execution within a minute pauses the rule');
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'automation-runtime',
  seconds: 25,
  order: 375,
  settings: { [`EquipmentControl__Points__${id.fan}__Writable`]: 'true' },
  run: async ({ client, url, administrator }) => verifyAutomationRuntime(client, url, administrator),
};
