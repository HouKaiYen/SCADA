import assert from 'node:assert/strict';
import { openSocket } from './page-subscriptions.mjs';
import { roleBody } from './role-fixtures.mjs';

const json = cookie => ({ Cookie: cookie, 'Content-Type': 'application/json' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(read, message, attempts = 200) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const value = await read();
    if (value) return value;
    await sleep(100);
  }
  return assert.fail(message);
}

// 規格 equipment-points「點位警報開關」與 security-alarm-arming「警報開關的手動與排程控制」。
// 第一段在伺服器執行中驗證手動、排程與授權；重新啟動後由 verifyPointArmingAfterRestart 確認保留。
export async function verifyPointArming(client, url, administrator) {
  const send = (method, path, body, cookie = administrator) => fetch(url + path, {
    method, headers: json(cookie), body: body === undefined ? undefined : JSON.stringify(body),
  });

  // 案場：hvac 子系統加一個專用頁面
  const configuration = await (await send('GET', '/api/site/configuration')).json();
  const page = crypto.randomUUID();
  const subsystems = configuration.subsystems.filter(item => item.enabled || item.pageIds.length > 0);
  const hvac = subsystems.find(item => item.id === 'hvac');
  const saved = await send('PUT', '/api/site/configuration', {
    revision: configuration.revision,
    pages: [...configuration.pages, { id: page, name: '警報開關頁' }],
    subsystems: [...subsystems.filter(item => item.id !== 'hvac'),
      { id: 'hvac', enabled: true, pageIds: [...(hvac?.pageIds ?? []), page] }],
  });
  assert.equal(saved.status, 200);

  // 三個偵測點位：紅外線 A、玻璃破碎提供警報開關，另一個沒有開關
  const source = {};
  const { rows: [device] } = await client.query(`
    INSERT INTO scada_devices (category_code, name, protocol) VALUES ('hvac', 'Arming simulator', 'simulation') RETURNING id`);
  for (const key of ['ir', 'glass', 'plain']) {
    const address = crypto.randomUUID();
    const { rows: [point] } = await client.query(`
      WITH new_point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
      INSERT INTO scada_point_bindings (point_id, address) SELECT id, $3 FROM new_point RETURNING point_id`,
    [device.id, 'arming-' + key, address]);
    source[key] = { address, id: point.point_id };
    assert.equal((await send('PUT', '/api/simulator/' + address, { value: 0 })).status, 204);
  }
  const id = { ir: crypto.randomUUID(), glass: crypto.randomUUID(), plain: crypto.randomUUID() };
  const detector = (key, name, text, armingSwitch) => ({
    id: id[key], name, addressId: source[key].id, decode: { mode: 'direct' }, offText: '正常', onText: '偵測',
    alarm: { enabled: true, condition: 'on', text, level: 1, armingSwitch },
  });
  const equipment = crypto.randomUUID();
  assert.equal((await send('POST', '/api/equipment', { id: equipment, name: '3F 保全區', subsystemId: 'hvac', pageId: page })).status, 201);
  const published = await send('PUT', '/api/equipment/' + equipment + '/points', {
    revision: 0, runPointId: null, cardRows: [], points: [
      detector('ir', '紅外線 A', '紅外線 A 偵測', true),
      detector('glass', '玻璃破碎', '玻璃破碎偵測', true),
      detector('plain', '無開關偵測', '無開關偵測', false),
    ],
  });
  assert.equal(published.status, 200, await published.clone().text());

  const arming = async key => (await client.query(
    'SELECT armed, source, updated_by FROM scada_point_arming WHERE point_id = $1', [id[key]])).rows[0];
  const command = (key, value, cookie, kind = 'arming') => send('POST', `/api/points/${id[key]}/commands`, { kind, value }, cookie);
  assert.equal(await arming('ir'), undefined, '沒有保存值時視為開啟');

  // 規格「監控畫面呈現控制對象」：監控快照提供每個警報開關的狀態、最後變更來源與下次排程
  const screen = `page:hvac:${page}`;
  const snapshot = async (cookie = administrator) => send('GET', `/api/screens/${screen}/snapshot`, undefined, cookie);
  const switchOf = async key => (await (await snapshot()).json()).arming.find(item => item.pointId === id[key]);
  assert.deepEqual((await (await snapshot()).json()).arming.map(item => item.pointId).sort(), [id.ir, id.glass].sort(),
    '只列出提供警報開關的點位');
  assert.deepEqual(await switchOf('ir'), { pointId: id.ir, armed: true, source: null, changedAt: null, next: null });

  // 授權：未登入 401；沒有控制權限、只有啟動權限都是 403，開關狀態不變
  assert.equal((await fetch(url + `/api/points/${id.ir}/commands`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'arming', value: 0 }),
  })).status, 401);
  const operator = { username: 'arming-operator', password: 'ArmingOperator2026!' };
  assert.equal((await send('POST', '/api/accounts', { ...operator, role: 'viewer' })).status, 201);
  const session = await fetch(url + '/api/sessions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(operator),
  });
  assert.equal(session.status, 204);
  const cookie = session.headers.get('set-cookie').split(';')[0];
  assert.equal((await command('ir', 0, cookie)).status, 403, '沒有手動控制權限');
  const saveRole = async actions => assert.equal((await send('PUT', '/api/roles/arming-role',
    roleBody('Arming role', { subsystems: [{ id: 'hvac', actions }] }))).status, 200);
  assert.equal((await send('PUT', '/api/accounts/' + operator.username + '/role', { roleId: 'viewer' })).status, 200);
  await saveRole(['view', 'controlStart']);
  assert.equal((await send('PUT', '/api/accounts/' + operator.username + '/role', { roleId: 'arming-role' })).status, 200);
  assert.equal((await command('ir', 0, cookie)).status, 403, '只有啟動權限不能切換警報開關');
  assert.equal((await snapshot(cookie)).status, 200, '有查看權限可讀取開關狀態');
  assert.equal((await send('PUT', '/api/roles/arming-role', roleBody('Arming role', { subsystems: [] }))).status, 200);
  assert.equal((await snapshot(cookie)).status, 403, '沒有頁面查看權限不能讀取開關狀態');
  await saveRole(['view', 'controlStart']);
  assert.equal(await arming('ir'), undefined, '被拒絕時開關狀態不變');
  const rejected = await client.query(`
    SELECT "Outcome", "TargetKind", "ExecutedAt" FROM scada_equipment_control_audit
    WHERE "PointId" = $1 AND "Actor" = $2 ORDER BY "AcceptedAt"`, [id.ir, operator.username]);
  assert.deepEqual(rejected.rows, [
    { Outcome: 'rejected', TargetKind: 'arming', ExecutedAt: null },
    { Outcome: 'rejected', TargetKind: 'arming', ExecutedAt: null }]);

  // 不是警報開關的對象或內容不正確
  assert.equal((await command('plain', 0)).status, 403, '點位沒有提供警報開關');
  assert.equal((await command('ir', 2)).status, 400, '警報開關只接受 1 或 0，其他值是驗證錯誤');
  assert.equal((await command('ir', 0, administrator, 'bogus')).status, 400);
  assert.equal(await arming('plain'), undefined);

  // 手動：有啟動與停止權限的操作員關閉，保存值與來源；不寫通訊設備（點位並未設定可寫入）
  await saveRole(['view', 'controlStart', 'controlStop']);
  const watcher = await openSocket(url, administrator);
  assert.equal((await watcher.call('SubscribeScreen', screen)).error, undefined);
  const closed = await command('ir', 0, cookie);
  assert.equal(closed.status, 200);
  const closedBody = await closed.json();
  assert.equal(closedBody.targetKind, 'arming');
  assert.equal(closedBody.outcome, 'written');
  assert.equal(closedBody.feedback, 'confirmed');
  assert.deepEqual(await arming('ir'), { armed: false, source: 'manual', updated_by: operator.username });
  await watcher.wait(frame => frame.target === 'ScreenSnapshotRequired');
  watcher.close();
  const manual = await switchOf('ir');
  assert.deepEqual([manual.armed, manual.source, manual.next], [false, 'manual', null]);
  assert.ok(Date.parse(manual.changedAt) > Date.now() - 60000);
  assert.equal(JSON.stringify(manual).includes(operator.username), false, '快照不揭露操作帳號');
  assert.equal(await arming('glass'), undefined, '其他偵測器的開關不受影響');
  assert.equal((await command('ir', 1)).status, 200);
  assert.deepEqual(await arming('ir'), { armed: true, source: 'manual', updated_by: 'admin' });
  console.log('PASS: equipment-points / point arming manual switch, stored source and permission checks');

  // 排程：手動關閉後排程到點開啟，兩筆命令都保留
  assert.equal((await command('ir', 0)).status, 200);
  const schedule = '/api/control/schedules/' + crypto.randomUUID();
  const firstAt = new Date(Date.now() + 8000).toISOString();
  const definition = { firstAt, weekly: false, holidays: [], targets: [{ pointId: id.ir, action: 'arm' }] };
  assert.equal((await send('PUT', schedule + '/draft', { revision: 0, definition: { ...definition, targets: [{ pointId: id.plain, action: 'arm' }] } })).status,
    400, '沒有提供警報開關的點位不能成為排程目標');
  assert.equal((await send('PUT', schedule + '/draft', { revision: 0, definition })).status, 200);
  assert.equal((await send('POST', schedule + '/revisions?revision=1', {})).status, 201);
  assert.equal((await send('PATCH', schedule + '?revision=2', { enabled: true })).status, 200);
  const upcoming = (await switchOf('ir')).next;
  assert.equal(upcoming.armed, true);
  assert.equal(Date.parse(upcoming.at), Date.parse(firstAt));
  await waitFor(async () => (await arming('ir'))?.armed === true, '排程沒有開啟警報開關', 300);
  const after = await switchOf('ir');
  assert.deepEqual([after.armed, after.source, after.next], [true, 'schedule', null], '單次排程執行後沒有下次');
  const scheduled = await arming('ir');
  assert.equal(scheduled.source, 'schedule');
  assert.equal(scheduled.updated_by, null);
  const history = await client.query(`
    SELECT "Source", "Value", "TargetKind", "Outcome", "Feedback" FROM scada_equipment_control_audit
    WHERE "PointId" = $1 AND "Outcome" = 'written' ORDER BY "AcceptedAt"`, [id.ir]);
  assert.deepEqual(history.rows, [
    { Source: 'Manual', Value: 0, TargetKind: 'arming', Outcome: 'written', Feedback: 'confirmed' },
    { Source: 'Manual', Value: 1, TargetKind: 'arming', Outcome: 'written', Feedback: 'confirmed' },
    { Source: 'Manual', Value: 0, TargetKind: 'arming', Outcome: 'written', Feedback: 'confirmed' },
    { Source: 'Schedule', Value: 1, TargetKind: 'arming', Outcome: 'written', Feedback: 'confirmed' }]);
  const audit = await (await send('GET', '/api/audit?limit=200&operation=control.arming')).json();
  const entry = audit.find(item => item.target === id.ir && item.source === 'Schedule');
  assert.ok(entry, '異動紀錄要有排程來源的警報開關切換');
  assert.equal(entry.operation, 'control.arming');
  assert.equal(entry.targetName, '3F 保全區 / 紅外線 A');
  assert.equal((await send('PATCH', schedule + '?revision=3', { enabled: false })).status, 200);
  assert.equal((await send('DELETE', schedule + '?revision=4')).status, 204);

  // 每週排程：下次是啟用之後的第一個時間點，假日例外的那次略過
  const weekly = '/api/control/schedules/' + crypto.randomUUID();
  const start = new Date(Date.now() - 24 * 3600 * 1000);
  const week = count => new Date(start.getTime() + count * 7 * 24 * 3600 * 1000);
  const holiday = week(1).toISOString().slice(0, 10);
  assert.equal((await send('PUT', weekly + '/draft', { revision: 0, definition: {
    firstAt: start.toISOString(), weekly: true, holidays: [holiday], targets: [{ pointId: id.ir, action: 'disarm' }],
  } })).status, 200);
  assert.equal((await send('POST', weekly + '/revisions?revision=1', {})).status, 201);
  assert.equal((await switchOf('ir')).next, null, '未啟用的排程不列為下次');
  assert.equal((await send('PATCH', weekly + '?revision=2', { enabled: true })).status, 200);
  const next = (await switchOf('ir')).next;
  assert.equal(next.armed, false);
  assert.equal(Date.parse(next.at), week(2).getTime());
  assert.equal((await send('PATCH', weekly + '?revision=3', { enabled: false })).status, 200);
  assert.equal((await send('DELETE', weekly + '?revision=4')).status, 204);
  assert.equal((await command('ir', 0)).status, 200);
  console.log('PASS: equipment-points / point arming schedule target, history and audit record');

  // 警報判斷（此時紅外線 A 的開關為關閉、玻璃破碎為開啟）
  const setValue = async (key, value) => assert.equal((await send('PUT', '/api/simulator/' + source[key].address, { value })).status, 204);
  const events = async key => (await client.query(`
    SELECT e.recovered_at, e.acknowledged_at FROM scada_alarm_events e JOIN scada_alarm_rules r ON r.id = e.rule_id
    WHERE r.origin_point_id = $1 ORDER BY e.raised_at`, [id[key]])).rows;
  await setValue('ir', 1);
  await setValue('glass', 1);
  await waitFor(async () => (await events('glass')).some(event => event.recovered_at === null), '玻璃破碎的開關開啟時應產生警報');
  await sleep(2500);
  assert.deepEqual(await events('ir'), [], '開關關閉時偵測觸發不產生警報');
  const sample = await client.query('SELECT value FROM scada_point_samples WHERE point_id = $1 ORDER BY sampled_at DESC LIMIT 1', [id.ir]);
  assert.equal(Number(sample.rows[0].value), 1, '開關關閉時仍照常記錄偵測狀態');
  // 偵測中開啟開關：立即產生警報
  assert.equal((await command('ir', 1)).status, 200);
  await waitFor(async () => (await events('ir')).some(event => event.recovered_at === null), '偵測中開啟開關應立即產生警報', 50);
  // 警報中關閉開關：尚未確認的警報轉為已復歸，維持未確認
  assert.equal((await command('ir', 0)).status, 200);
  const recovered = await waitFor(async () => (await events('ir')).find(event => event.recovered_at !== null), '關閉開關後警報應復歸', 50);
  assert.equal(recovered.acknowledged_at, null, '復歸後仍維持未確認');
  await setValue('ir', 0);
  await setValue('glass', 0);
  console.log('PASS: equipment-points / point arming gates alarms, re-evaluates when armed and recovers when disarmed');
  return { id, source };
}

// 重新啟動後警報開關的狀態保留（伺服器重啟後原登入已失效，以資料表確認；警報判斷每輪從同一資料表讀取）。
export async function verifyPointArmingAfterRestart(client, state) {
  const row = (await client.query('SELECT armed, source FROM scada_point_arming WHERE point_id = $1', [state.id.ir])).rows[0];
  assert.deepEqual(row, { armed: false, source: 'manual' }, '重新啟動後保留關閉狀態與來源');
  console.log('PASS: equipment-points / point arming state is kept after restart');
}

// 本檔有兩個情境（重啟前、重啟後），故 scenario 為陣列。
export const scenario = [
  {
    name: 'point-arming',
    // 登入每分鐘有次數限制；本情境需要登入新帳號，與登入速率限制情境相隔夠遠
    order: 250,
    run: async ({ url, administrator, client, shared }) => {
      shared.pointArming = await verifyPointArming(client, url, administrator);
    },
  },
  {
    name: 'point-arming-after-restart',
    order: 20,
    phase: 'afterRestart',
    run: async ({ client, shared }) => {
      await verifyPointArmingAfterRestart(client, shared.pointArming);
    },
  },
];
