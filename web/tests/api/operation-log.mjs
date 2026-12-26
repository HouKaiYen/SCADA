import assert from 'node:assert/strict';
import { roleBody } from './role-fixtures.mjs';

const id = {
  sensor: 'a7c00000-0000-4000-8000-000000000001',
  lamp: 'a7c00000-0000-4000-8000-000000000002',
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// 規格 operation-log「操作紀錄內容」「該觸發卻未執行的紀錄」「操作紀錄查詢」。
async function verifyOperationLog(client, url, administrator) {
  const send = (method, path, body, cookie = administrator) => fetch(url + path, {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const read = async (query, cookie) => {
    const response = await send('GET', '/api/operation-log' + query, undefined, cookie);
    assert.equal(response.status, 200, await response.clone().text());
    return response.json();
  };
  async function until(check, message) {
    // 完整套件中採集一輪可能需要數秒
    for (let attempt = 0; attempt < 300; attempt++) {
      const result = await check();
      if (result) return result;
      await sleep(100);
    }
    assert.fail(message);
  }

  const { rows: [device] } = await client.query(`
    INSERT INTO scada_devices(category_code, name, protocol)
    VALUES ('lighting', 'Operation log fixture', 'simulation') RETURNING id`);
  for (const [name, pointId] of Object.entries(id)) {
    await client.query('INSERT INTO scada_points(id, device_id, name, enabled) VALUES ($1, $2, $3, true)',
      [pointId, device.id, name === 'sensor' ? '走廊感應' : '開關']);
    await client.query('INSERT INTO scada_point_bindings(point_id, address) VALUES ($1, $2)',
      [pointId, 'operation-log-' + name]);
  }
  const equipment = crypto.randomUUID();
  await client.query(
    "INSERT INTO scada_equipment (id, name, subsystem_id, revision) VALUES ($1, '紀錄測試燈', 'lighting', 0)", [equipment]);
  await client.query(
    "INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit) VALUES ($1, $2, 0, '熄滅', '點亮', '')",
    [id.lamp, equipment]);
  const set = value => send('PUT', '/api/simulator/operation-log-sensor', { value });
  assert.equal((await set(0)).status, 204);

  const rule = crypto.randomUUID();
  const name = '紀錄測試規則';
  const node = (nodeId, config) => ({ id: nodeId, config, x: 0, y: 0 });
  const definition = {
    name,
    nodes: [
      node('p', { kind: 'point', pointId: id.sensor }),
      node('on', { kind: 'compare', op: 'eq', value: 1 }),
      node('lamp', { kind: 'action', pointId: id.lamp, arming: false, onTrue: 1, onFalse: null }),
      node('note', { kind: 'notify', level: null, text: '走廊燈已開' }),
    ],
    edges: [{ from: 'p', to: 'on' }, { from: 'on', to: 'lamp' }, { from: 'on', to: 'note' }],
  };
  const path = '/api/control/interlocks/' + rule;
  assert.equal((await send('PUT', path + '/draft', { revision: 0, definition })).status, 200);
  assert.equal((await send('POST', path + '/revisions?revision=1')).status, 201);
  assert.equal((await send('PATCH', path + '?revision=2', { enabled: true })).status, 200);
  await until(async () => (await (await send('GET', path)).json()).state?.results?.on === false, '沒有起始狀態');
  assert.equal((await set(1)).status, 204);

  const mine = `?equipment=${equipment}`;
  const byRule = await until(async () => {
    const { items } = await read(`?text=${encodeURIComponent(name)}&source=rule`);
    return items.length >= 2 && items;
  }, '沒有連動紀錄');
  const note = byRule.find(item => item.action === 'log');
  assert.deepEqual([note.actor, note.detail, note.result], [name, '走廊燈已開', 'success']);
  const control = byRule.find(item => item.action === 'control');
  assert.deepEqual([control.target, control.value, control.valueText, control.result, control.equipmentId],
    ['紀錄測試燈－開關', 1, '點亮', 'success', equipment]);
  assert.equal((await send('POST', `/api/points/${id.lamp}/commands`, { value: 0 })).status, 200);
  const manual = (await read(mine + '&source=manual')).items;
  assert.deepEqual([manual.length, manual[0].actor, manual[0].valueText], [1, 'admin', '熄滅']);
  const toggles = (await read(`?text=${encodeURIComponent(name)}&source=manual`)).items;
  assert.deepEqual(toggles.map(item => [item.action, item.target, item.result]), [
    ['control.interlock-enable', `連動「${name}」`, 'success'],
    ['control.interlock-publish', `連動「${name}」`, 'success'],
  ]);
  console.log('PASS: operation-log / manual, rule and switching records');

  // 輸入中斷只記一次，且不送控制
  await client.query('UPDATE scada_points SET enabled = false WHERE id = $1', [id.sensor]);
  const skipped = await until(async () => {
    const { items } = await read(`?text=${encodeURIComponent(name)}&result=skipped`);
    return items.length > 0 && items;
  }, '沒有未執行紀錄');
  await sleep(1500);
  assert.equal((await read(`?text=${encodeURIComponent(name)}&result=skipped`)).items.length, 1);
  assert.deepEqual([skipped[0].source, skipped[0].action, skipped[0].reason], ['rule', 'rule', 'inputUnavailable']);
  assert.match(skipped[0].detail, /走廊感應/);
  console.log('PASS: operation-log / unavailable input is recorded once');

  // 以時間游標分頁，不重不漏
  const all = (await read(`?text=${encodeURIComponent(name)}&limit=200`)).items;
  const paged = [];
  let next = null;
  do {
    const page = await read(`?text=${encodeURIComponent(name)}&limit=2` + (next ? '&before=' + next : ''));
    paged.push(...page.items);
    next = page.next;
  } while (next);
  assert.deepEqual(paged.map(item => item.id), all.map(item => item.id));
  assert.ok(all.every((item, index) => index === 0 || Date.parse(all[index - 1].at) >= Date.parse(item.at)));
  assert.equal((await read(`?subsystem=hvac&text=${encodeURIComponent(name)}`)).items.length, 0);
  // 只查指定的動作
  const switched = (await read('?action=control.interlock-enable&action=control.interlock-disable&limit=200')).items;
  assert.ok(switched.some(item => item.action === 'control.interlock-enable' && item.target.includes(name)));
  assert.ok(switched.every(item => ['control.interlock-enable', 'control.interlock-disable'].includes(item.action)));
  assert.equal((await send('GET', '/api/operation-log?limit=0')).status, 400);
  assert.equal((await send('GET', '/api/operation-log?source=nobody')).status, 400);
  console.log('PASS: operation-log / filters and cursor paging');

  // 排程來源：排程背景工作寫入的控制稽核（停機錯過、假日例外、回饋逾時）
  const scheduled = '紀錄測試排程';
  for (const [outcome, reason, at] of [
    ['skipped', 'missed', '2026-01-01T00:00:00Z'],
    ['skipped', 'holiday', '2026-01-02T00:00:00Z'],
    ['written', 'timedOut', '2026-01-03T00:00:00Z'],
  ]) {
    await client.query(`INSERT INTO scada_equipment_control_audit
      ("Id", "PointId", "Actor", "Source", "Value", "AcceptedAt", "Outcome", "Reason", "SourceName")
      VALUES ($1, $2, 'bdd-run', 'Schedule', 1, $3, $4, $5, $6)`,
      [crypto.randomUUID(), id.lamp, at, outcome, reason, scheduled]);
  }
  const runs = (await read(`?source=schedule&text=${encodeURIComponent(scheduled)}`)).items;
  assert.deepEqual(runs.map(item => [item.result, item.reason, item.scheduledAt === null]),
    [['timeout', 'timedOut', true], ['skipped', 'holiday', false], ['missed', 'missed', false]]);
  assert.equal((await read(`?result=missed&text=${encodeURIComponent(scheduled)}`)).items.length, 1);
  assert.equal((await read(`?from=2026-01-02T00:00:00Z&to=2026-01-03T00:00:00Z&text=${encodeURIComponent(scheduled)}`))
    .items.length, 1);
  console.log('PASS: operation-log / schedule records with not-executed reasons');

  // 查看權：只看得到可查看子系統的紀錄
  assert.equal((await send('GET', '/api/operation-log', undefined, '')).status, 401);
  const account = { username: 'log-viewer', password: 'LogViewer2026!!' };
  const role = subsystem => send('PUT', '/api/roles/log-role',
    roleBody('Log role', { subsystems: [{ id: subsystem, actions: ['view'] }] }));
  assert.equal((await role('hvac')).status, 200);
  assert.equal((await send('POST', '/api/accounts', { ...account, role: 'viewer' })).status, 201);
  assert.equal((await send('PUT', `/api/accounts/${account.username}/role`, { roleId: 'log-role' })).status, 200);
  // 登入每分鐘有次數限制，前面情境的登入可能仍在同一時段內
  let session;
  for (let attempt = 0; attempt < 40; attempt++) {
    session = await send('POST', '/api/sessions', account, '');
    if (session.status !== 429) break;
    await sleep(2000);
  }
  assert.equal(session.status, 204);
  const cookie = session.headers.get('set-cookie').split(';')[0];
  assert.equal((await read(`?text=${encodeURIComponent(name)}`, cookie)).items.length, 0);
  assert.equal((await role('lighting')).status, 200);
  assert.equal((await read(`?text=${encodeURIComponent(name)}&limit=200`, cookie)).items.length, all.length);
  console.log('PASS: operation-log / only viewable equipment is listed');

  assert.equal((await send('DELETE', path + '?revision=3')).status, 204);
  const removed = (await read(`?text=${encodeURIComponent(name)}&source=manual`)).items;
  assert.deepEqual(removed.map(item => [item.action, item.target]), ['delete', 'enable', 'publish']
    .map(action => ['control.interlock-' + action, `連動「${name}（已刪除）」`]));
  const changes = await (await send('GET', '/api/audit?category=config&limit=200')).json();
  assert.equal(changes.find(item => item.operation === 'control.interlock-delete' && item.target === rule).targetName,
    name + '（已刪除）');

  // 沒有保存名稱的舊紀錄
  const forgotten = crypto.randomUUID();
  await client.query(`INSERT INTO scada_audit_events ("Id", "OccurredAt", "Actor", "Operation", "Target", "StatusCode")
    VALUES ($1, now(), 'bdd-old', 'schedule.enable', $2, 200)`, [crypto.randomUUID(), forgotten]);
  assert.equal((await read('?text=bdd-old')).items[0].target, `排程 已刪除（${forgotten.slice(0, 8)}）`);
  console.log('PASS: operation-log / 對象已刪除：顯示操作當時的名稱');

  // 排程時間由幾點改成幾點
  const schedule = crypto.randomUUID();
  const schedulePath = '/api/control/schedules/' + schedule;
  const timed = '紀錄測試時間';
  let revision = 0;
  const publish = async (time, value) => {
    const draft = await send('PUT', schedulePath + '/draft', { revision, definition: { name: timed, mode: 'weekly',
      days: [1], holidays: [], targets: [{ pointId: id.lamp, kind: 'control' }],
      entries: [{ time, actions: [{ target: 0, op: 'set', value }] }] } });
    assert.equal(draft.status, 200, await draft.clone().text());
    const published = await send('POST', `${schedulePath}/revisions?revision=${revision + 1}`);
    assert.equal(published.status, 201, await published.clone().text());
    revision += 2;
  };
  await publish('08:00', 1);
  await publish('07:30', 1);
  await publish('07:30', 0);
  const publications = async () => (await read(`?text=${encodeURIComponent(timed)}`)).items
    .filter(item => item.action === 'schedule.publish').map(item => [item.target, item.detail]);
  assert.deepEqual(await publications(), [[`排程「${timed}」`, null], [`排程「${timed}」`, '08:00 → 07:30'], [`排程「${timed}」`, null]]);
  assert.equal((await send('DELETE', `${schedulePath}?revision=${revision}`)).status, 204);
  assert.deepEqual((await publications())[1], [`排程「${timed}（已刪除）」`, '08:00 → 07:30']);
  console.log('PASS: operation-log / 排程時間由幾點改成幾點');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'operation-log',
  order: 377,
  settings: { [`EquipmentControl__Points__${id.lamp}__Writable`]: 'true' },
  run: async ({ client, url, administrator }) => verifyOperationLog(client, url, administrator),
};
