import assert from 'node:assert/strict';
import { roleBody } from './role-fixtures.mjs';
import { entry, nextMinute, siteTime } from './schedule-fixtures.mjs';

const json = cookie => ({ Cookie: cookie, 'Content-Type': 'application/json' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const minute = date => new Date(Math.floor(date.getTime() / 60000) * 60000);
const hours = count => new Date(Date.now() + count * 3600000);
const everyDay = [0, 1, 2, 3, 4, 5, 6];

async function waitFor(read, message, attempts) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const value = await read();
    if (value) return value;
    await sleep(100);
  }
  return assert.fail(message);
}

// 規格 control-history「控制對象狀態摘要」「最近控制紀錄」與 schedule-editing「排程清單」「排程發布與權限」。
async function verifyControlHistory(client, url, administrator) {
  const send = (method, path, body, cookie = administrator) => fetch(url + path, {
    method, headers: json(cookie), body: body === undefined ? undefined : JSON.stringify(body),
  });
  const read = async (path, cookie) => {
    const response = await send('GET', path, undefined, cookie);
    assert.equal(response.status, 200, path + ' ' + await response.clone().text());
    return response.json();
  };

  // 案場：hvac 子系統加一個專用頁面
  const configuration = await read('/api/site/configuration');
  const page = crypto.randomUUID();
  const subsystems = configuration.subsystems.filter(item => item.enabled || item.pageIds.length > 0);
  const hvac = subsystems.find(item => item.id === 'hvac');
  assert.equal((await send('PUT', '/api/site/configuration', {
    revision: configuration.revision,
    pages: [...configuration.pages, { id: page, name: '控制紀錄頁' }],
    subsystems: [...subsystems.filter(item => item.id !== 'hvac'),
      { id: 'hvac', enabled: true, pageIds: [...(hvac?.pageIds ?? []), page] }],
  })).status, 200);

  // 三個提供警報開關的偵測點位：A、B 供排程使用，C 沒有任何排程與紀錄
  const { rows: [device] } = await client.query(`
    INSERT INTO scada_devices (category_code, name, protocol) VALUES ('hvac', 'History simulator', 'simulation') RETURNING id`);
  const id = { a: crypto.randomUUID(), b: crypto.randomUUID(), c: crypto.randomUUID() };
  const points = [];
  for (const [key, name] of [['a', '紅外線 A'], ['b', '紅外線 B'], ['c', '紅外線 C']]) {
    const address = crypto.randomUUID();
    const { rows: [source] } = await client.query(`
      WITH new_point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
      INSERT INTO scada_point_bindings (point_id, address) SELECT id, $3 FROM new_point RETURNING point_id`,
    [device.id, 'history-' + key, address]);
    assert.equal((await send('PUT', '/api/simulator/' + address, { value: 1 })).status, 204);
    points.push({ id: id[key], name, addressId: source.point_id, decode: { mode: 'direct' }, offText: '正常', onText: '偵測',
      alarm: { enabled: true, condition: 'on', text: name + '偵測', level: 1, armingSwitch: true } });
  }
  const equipment = crypto.randomUUID();
  assert.equal((await send('POST', '/api/equipment', { id: equipment, name: '紀錄保全區', subsystemId: 'hvac', pageId: page })).status, 201);
  const saved = await send('PUT', '/api/equipment/' + equipment + '/points',
    { revision: 0, runPointId: null, cardRows: [], points });
  assert.equal(saved.status, 200, await saved.clone().text());

  const summaryPath = (point, kind = 'arming') => `/api/control/targets?pointId=${point}&kind=${kind}`;
  const summaryOf = async (point, kind) => (await read(summaryPath(point, kind)))[0];
  const historyPath = (point, query = '') => `/api/control/targets/${point}/history?kind=arming${query}`;
  const command = async (point, value) => {
    const response = await send('POST', `/api/points/${point}/commands`, { kind: 'arming', value });
    assert.equal(response.status, 200);
    return response.json();
  };

  // 沒有排程、沒有紀錄
  const untouched = await summaryOf(id.c);
  assert.deepEqual([untouched.current.value, untouched.last, untouched.next], [1, null, null]);
  assert.deepEqual(await read(historyPath(id.c)), []);
  // 控制對象的目前狀態取點位最新樣本
  await waitFor(async () => (await summaryOf(id.c, 'control')).current?.value === 1, '沒有回傳點位最新值', 100);
  assert.equal((await send('GET', summaryPath(id.c, 'bogus'))).status, 400);
  assert.deepEqual(await read('/api/control/targets'), []);
  // 一次查多個對象：不存在的不列入，其餘與單獨查相同
  const several = await read(`${summaryPath(id.a)}&pointId=${id.c}&pointId=${crypto.randomUUID()}`);
  assert.deepEqual(several.map(item => item.pointId).sort(), [id.a, id.c].sort());
  assert.deepEqual(several.find(item => item.pointId === id.c), untouched);
  console.log('PASS: control-history / summary of a target without schedule or records');

  // 排程清單與草稿預覽
  const first = minute(hours(3));
  const second = minute(hours(6));
  const holiday = siteTime(hours(72)).date;
  const weeklyId = crypto.randomUUID();
  const weekly = '/api/control/schedules/' + weeklyId;
  const targets = [{ kind: 'arming', pointId: id.a }, { kind: 'arming', pointId: id.b }];
  const definition = {
    name: 'BDD 保全區上下班', mode: 'weekly', days: everyDay, holidays: [holiday], targets,
    entries: [entry(siteTime(first).time, { target: 0, op: 'disarm' }, { target: 1, op: 'disarm' }),
      entry(siteTime(second).time, { target: 0, op: 'arm' })],
  };
  assert.equal((await send('PUT', weekly + '/draft', { revision: 0, definition })).status, 200);
  const listed = async () => (await read('/api/control/schedules')).find(item => item.id === weeklyId);
  const draftOnly = await listed();
  assert.deepEqual([draftOnly.revision, draftOnly.enabled, draftOnly.published, draftOnly.hasUnpublishedChanges, draftOnly.next],
    [1, false, null, true, null]);
  assert.equal(draftOnly.draft.name, 'BDD 保全區上下班');
  assert.deepEqual(draftOnly.targets.map(target => [target.kind, target.pointId, target.name, target.subsystemId, target.valid]),
    [['arming', id.a, '紀錄保全區－紅外線 A', 'hvac', true], ['arming', id.b, '紀錄保全區－紅外線 B', 'hvac', true]]);

  const occurrences = await read(weekly + '/occurrences?days=7');
  assert.equal(occurrences.length, 14, '每天兩個時間點，含假日例外');
  assert.equal(Date.parse(occurrences[0].at), first.getTime());
  assert.deepEqual(occurrences[0].actions, [
    { kind: 'arming', pointId: id.a, value: 0, valid: true }, { kind: 'arming', pointId: id.b, value: 0, valid: true }]);
  assert.deepEqual(occurrences[1].actions, [{ kind: 'arming', pointId: id.a, value: 1, valid: true }]);
  assert.equal(occurrences.filter(item => item.holiday).length, 2);
  assert.equal((await read(weekly + '/occurrences')).length, 14, '預設 7 天');
  assert.equal((await send('GET', weekly + '/occurrences?days=0')).status, 400);
  assert.equal((await send('GET', weekly + '/occurrences?days=32')).status, 400);
  assert.equal((await send('GET', `/api/control/schedules/${crypto.randomUUID()}/occurrences`)).status, 404);
  console.log('PASS: control-history / schedule list and 7 day preview of the draft');

  assert.equal((await send('POST', weekly + '/revisions?revision=1', {})).status, 201);
  assert.equal((await listed()).next, null, '停用中的排程沒有下次執行');
  assert.equal((await send('PATCH', weekly + '?revision=2', { enabled: true })).status, 200);
  // 改草稿但不發布：清單標示草稿，下次執行仍依已發布版本
  const changed = { ...definition, entries: [entry(siteTime(hours(1)).time, { target: 0, op: 'arm' })] };
  assert.equal((await send('PUT', weekly + '/draft', { revision: 3, definition: changed })).status, 200);
  const enabled = await listed();
  assert.deepEqual([enabled.enabled, enabled.hasUnpublishedChanges, Date.parse(enabled.next.at)], [true, true, first.getTime()]);
  assert.deepEqual(enabled.next.actions, [
    { kind: 'arming', pointId: id.a, value: 0 }, { kind: 'arming', pointId: id.b, value: 0 }]);
  const scheduled = await summaryOf(id.a);
  assert.deepEqual([scheduled.next.scheduleId, scheduled.next.name, scheduled.next.value, Date.parse(scheduled.next.at)],
    [weeklyId, 'BDD 保全區上下班', 0, first.getTime()]);
  console.log('PASS: control-history / next run follows the published version');

  // 單次排程的時間已過不可發布
  const past = '/api/control/schedules/' + crypto.randomUUID();
  const { date, time } = siteTime(hours(-1));
  assert.equal((await send('PUT', past + '/draft', { revision: 0, definition: {
    name: 'BDD 已過', mode: 'once', date, holidays: [], targets, entries: [entry(time, { target: 0, op: 'arm' })],
  } })).status, 200);
  const refused = await send('POST', past + '/revisions?revision=1', {});
  assert.equal(refused.status, 400);
  assert.deepEqual((await refused.json()).errors, { '': ['單次排程的時間已過'] });
  assert.equal((await send('DELETE', past + '?revision=1')).status, 204);
  console.log('PASS: control-history / a one-off schedule in the past cannot be published');

  // 手動之後由排程覆蓋，再由手動覆蓋排程
  const manual = await command(id.a, 0);
  const afterManual = await summaryOf(id.a);
  assert.deepEqual([afterManual.current.value, afterManual.last.source, afterManual.last.actor, afterManual.last.name,
    afterManual.last.outcome], [0, 'manual', 'admin', 'admin', 'written']);
  const onceId = crypto.randomUUID();
  const once = '/api/control/schedules/' + onceId;
  const fireAt = siteTime(nextMinute(10000));
  assert.equal((await send('PUT', once + '/draft', { revision: 0, definition: {
    name: 'BDD 單次開啟', mode: 'once', date: fireAt.date, holidays: [], targets,
    entries: [entry(fireAt.time, { target: 0, op: 'arm' })],
  } })).status, 200);
  assert.equal((await send('POST', once + '/revisions?revision=1', {})).status, 201);
  assert.equal((await send('PATCH', once + '?revision=2', { enabled: true })).status, 200);
  const fired = await waitFor(async () => {
    const summary = await summaryOf(id.a);
    return summary.last.source === 'schedule' && summary.last.outcome === 'written' && summary;
  }, '單次排程沒有執行', 900);
  assert.deepEqual([fired.current.value, fired.last.name, fired.last.scheduleId, fired.last.actor, fired.last.value],
    [1, 'BDD 單次開啟', onceId, null, 1]);
  const again = await command(id.a, 0);
  const history = await read(historyPath(id.a));
  assert.deepEqual(history.map(item => [item.source, item.value]), [['manual', 0], ['schedule', 1], ['manual', 0]]);
  assert.deepEqual([history[0].id, history[0].overriddenBy], [again.id, null]);
  assert.deepEqual([history[1].overriddenBy.id, history[1].overriddenBy.source, history[1].overriddenBy.name],
    [again.id, 'manual', 'admin']);
  assert.deepEqual([history[2].id, history[2].overriddenBy.source, history[2].overriddenBy.name],
    [manual.id, 'schedule', 'BDD 單次開啟']);
  console.log('PASS: control-history / manual and scheduled changes, newest first with what overrode them');

  // 最多 20 筆，較舊的紀錄以時間區間查詢
  for (let index = 0; index < 20; index++) await command(id.a, index % 2);
  const recent = await read(historyPath(id.a));
  assert.equal(recent.length, 20);
  const times = recent.map(item => Date.parse(item.at));
  assert.deepEqual(times, [...times].sort((x, y) => y - x));
  assert.equal((await read(historyPath(id.a, '&take=5'))).length, 5);
  assert.equal((await send('GET', historyPath(id.a, '&take=21'))).status, 400);
  assert.equal((await send('GET', historyPath(id.a, '&take=0'))).status, 400);
  const older = await read(historyPath(id.a, '&to=' + encodeURIComponent(recent.at(-1).at)));
  assert.equal(older.length, 3);
  assert.equal((await read(historyPath(id.a, '&from=' + encodeURIComponent(recent.at(-1).at)))).length, 20);
  console.log('PASS: control-history / at most 20 records, older ones by time range');

  // 授權：沒有該子系統查看權 403，有查看權可讀取
  const account = { username: 'history-viewer', password: 'HistoryViewer2026!' };
  assert.equal((await send('PUT', '/api/roles/history-role', roleBody('History role'))).status, 200);
  assert.equal((await send('POST', '/api/accounts', { ...account, role: 'viewer' })).status, 201);
  assert.equal((await send('PUT', '/api/accounts/' + account.username + '/role', { roleId: 'history-role' })).status, 200);
  // 登入每分鐘有次數限制，前面情境的登入可能仍在同一時段內
  const session = await waitFor(async () => {
    const response = await fetch(url + '/api/sessions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(account),
    });
    if (response.status !== 429) return response;
    await sleep(2000);
    return null;
  }, '登入持續受限', 40);
  assert.equal(session.status, 204);
  const cookie = session.headers.get('set-cookie').split(';')[0];
  assert.deepEqual(await read(summaryPath(id.a), cookie), []);
  assert.equal((await send('GET', summaryPath(id.a), undefined, '')).status, 401);
  const paths = ['/api/control/schedules', weekly + '/occurrences', historyPath(id.a)];
  for (const path of paths) {
    assert.equal((await send('GET', path, undefined, cookie)).status, 403, path);
    assert.equal((await send('GET', path, undefined, '')).status, 401, path);
  }
  assert.equal((await send('PUT', '/api/roles/history-role',
    roleBody('History role', { subsystems: [{ id: 'hvac', actions: ['view'] }] }))).status, 200);
  for (const path of paths) await read(path, cookie);
  assert.equal((await read(summaryPath(id.a), cookie)).length, 1);
  assert.ok((await read('/api/control/schedules', cookie)).some(item => item.id === weeklyId));
  console.log('PASS: control-history / view permission is required');

  assert.equal((await send('DELETE', weekly + '?revision=4')).status, 204);
  assert.equal((await send('DELETE', once + '?revision=3')).status, 204);
  // 警報開關也依受理順序：同時送出的兩筆都成功，先受理者被後者覆蓋，保存值等於後者
  const toggles = await Promise.all([command(id.c, 0), command(id.c, 1)]);
  assert.deepEqual(toggles.map(item => item.outcome), ['written', 'written']);
  const [later, earlier] = await read(historyPath(id.c));
  assert.deepEqual([later.overriddenBy, earlier.overriddenBy?.id], [null, later.id]);
  assert.equal((await summaryOf(id.c)).current.value, later.value);
  console.log('PASS: control-history / simultaneous commands run in acceptance order');
  assert.equal((await send('DELETE', '/api/equipment/' + equipment)).status, 204);
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'control-history',
  seconds: 65,
  order: 370,
  run: async ({ url, administrator, client }) => {
    await verifyControlHistory(client, url, administrator);
  },
};
