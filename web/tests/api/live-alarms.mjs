import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { openSocket } from './page-subscriptions.mjs';
import { roleBody, unthrottled } from './role-fixtures.mjs';

const subsystem = 'parking';
const other = 'intercom';
const base = Date.UTC(2026, 0, 5);
const at = seconds => new Date(base + seconds * 1000).toISOString();

/** 直接寫入事件：這裡只驗證讀取與確認，不經過規則判斷。 */
async function raise(database, events) {
  const rows = events.map((event, index) => ({
    id: randomUUID(), level: '一般', subsystem, raised: at(index), recovered: null, points: [], ...event }));
  await database.query(`
    INSERT INTO scada_alarm_events (id, rule_name, rule_category, raised_at, recovered_at, priority, level,
      subsystem_id, alarm_text, triggered_point_ids, incomplete)
    SELECT (item->>'id')::uuid, 'live-alarms', item->>'subsystem', (item->>'raised')::timestamptz,
      (item->>'recovered')::timestamptz, 3, item->>'level', item->>'subsystem', 'live-alarms',
      ARRAY(SELECT jsonb_array_elements_text(item->'points'))::uuid[], false
    FROM jsonb_array_elements($1::jsonb) AS item`, [JSON.stringify(rows)]);
  return rows.map(({ id }) => id);
}

async function run({ url, administrator, client: database }) {
  const api = (path, cookie = administrator, method = 'GET', body) => fetch(url + path, {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = async (path, cookie) => {
    const response = await api(path, cookie);
    assert.equal(response.status, 200, path);
    return response.json();
  };
  const list = (query, cookie) => json(`/api/alarms?state=active&subsystem=${subsystem}${query}`, cookie);
  const counts = (query = `?subsystem=${subsystem}`, cookie) => json('/api/alarm-counts' + query, cookie);
  const summary = ({ levels }) => Object.fromEntries(
    levels.map(({ level, active, unacknowledged }) => [level, [active, unacknowledged]]));
  const clear = () => database.query("DELETE FROM scada_alarm_events WHERE rule_name = 'live-alarms'");

  const builtIn = (await json('/api/roles')).find(item => item.id === 'operator');
  const { rows: previous } = await database.query(
    'SELECT id, enabled FROM scada_site_subsystems WHERE id = ANY($1)', [[subsystem, other]]);
  await database.query(`INSERT INTO scada_site_subsystems (id, enabled, sort_order) SELECT unnest($1::text[]), true, 0
    ON CONFLICT (id) DO UPDATE SET enabled = true`, [[subsystem, other]]);
  const role = grants => api('/api/roles/operator', administrator, 'PUT', roleBody(builtIn.name, grants));
  const accounts = { operator: 'live-alarms-operator', viewer: 'live-alarms-viewer' };
  const signIn = async (username, id) => {
    const account = { username, password: 'LiveAlarmsOnly2026!' };
    assert.equal((await api('/api/accounts', administrator, 'POST', { ...account, role: id })).status, 201);
    const login = await unthrottled(() => api('/api/sessions', '', 'POST', account));
    assert.equal(login.status, 204);
    return login.headers.get('set-cookie').split(';')[0];
  };
  const sockets = [];
  await clear();
  try {
    assert.equal((await role({ subsystems: [{ id: subsystem, actions: ['view', 'controlStart'] }] })).status, 200);
    const operator = await signIn(accounts.operator, 'operator');

    // 則數
    assert.equal((await fetch(url + '/api/alarm-counts')).status, 401);
    assert.deepEqual(await counts(), { through: null, levels: ['重大', '一般', '提示'].map(
      level => ({ level, active: 0, unacknowledged: 0 })) });
    const recovered = at(9000);
    const ids = await raise(database, [
      ...Array.from({ length: 100 }, () => ({ level: '重大', recovered })),
      ...Array.from({ length: 149 }, () => ({})),
      // 沒有分級的警報比照一般
      { level: null },
      ...Array.from({ length: 5 }, () => ({ level: '提示' })),
      { subsystem: other, level: '重大' },
    ]);
    const own = ids.slice(0, 255);
    assert.deepEqual(summary(await counts()), { 重大: [100, 100], 一般: [150, 150], 提示: [5, 5] });
    assert.deepEqual(summary(await counts('?level=' + encodeURIComponent('提示') + '&subsystem=' + subsystem)),
      { 重大: [0, 0], 一般: [0, 0], 提示: [5, 5] });
    assert.deepEqual(summary(await counts('', operator)), { 重大: [100, 100], 一般: [150, 150], 提示: [5, 5] },
      '只計算可查看的子系統');
    assert.equal((await api('/api/alarm-counts?level=unknown')).status, 400);
    console.log('PASS: live-alarms / counts per level follow the viewable subsystems');

    // 分批：等級高到低、同等級由早到晚，沒有遺漏或重複
    const first = await list('');
    assert.deepEqual(first.map(({ id }) => id), own.slice(0, 100));
    // 讀取期間前 10 則被確認並離開清單
    await database.query("UPDATE scada_alarm_events SET acknowledged_at = now(), acknowledged_by = 'someone' WHERE id = ANY($1)",
      [own.slice(90, 100)]);
    const second = await list('&after=' + first.at(-1).id);
    assert.deepEqual(second.map(({ id }) => id), own.slice(100, 200));
    const third = await list('&after=' + second.at(-1).id);
    assert.deepEqual(third.map(({ id }) => id), own.slice(200));
    assert.deepEqual(await list('&after=' + third.at(-1).id), []);
    assert.equal((await api('/api/alarms?state=active&after=' + randomUUID())).status, 400);
    assert.equal((await api('/api/alarms?state=active&after=' + ids.at(-1), operator)).status, 400,
      '看不到的警報不能當作接續位置');
    console.log('PASS: live-alarms / batches continue after the last alarm without gaps');

    // 篩選
    const level = encodeURIComponent('提示');
    assert.deepEqual((await list('&level=' + level)).map(({ id }) => id), own.slice(250));
    assert.equal((await list('&level=' + encodeURIComponent('一般') + '&limit=1000')).length, 150);
    await database.query("UPDATE scada_alarm_events SET acknowledged_at = now(), acknowledged_by = 'someone' WHERE id = $1",
      [own[250]]);
    assert.deepEqual((await list('&acknowledged=false&level=' + level)).map(({ id }) => id), own.slice(251));
    assert.deepEqual((await list('&acknowledged=true&level=' + level)).map(({ id }) => id), [own[250]]);
    assert.deepEqual((await list('&order=newest&limit=2&level=' + level)).map(({ id }) => id), [own[254], own[253]]);
    assert.equal((await api('/api/alarms?state=active&order=other')).status, 400);
    const points = [randomUUID(), randomUUID(), randomUUID()];
    const [one, both] = await raise(database, [
      { points: [points[0]] }, { points: [points[1], points[2]] }, { points: [points[0]], recovered },
      { points: [randomUUID()] }]);
    const byPoint = await list(`&recovered=false&pointId=${points[0]}&pointId=${points[1]}`);
    assert.deepEqual(byPoint.map(({ id }) => id), [one, both]);
    const many = Array.from({ length: 101 }, () => 'pointId=' + randomUUID());
    assert.equal((await api('/api/alarms?state=active&' + many.slice(1).join('&'))).status, 200);
    assert.equal((await api('/api/alarms?state=active&' + many.join('&'))).status, 400, '每次最多 100 個點位');
    console.log('PASS: live-alarms / filters by level, acknowledgement and points');

    // 全部確認
    const socket = await openSocket(url, operator);
    sockets.push(socket);
    const acknowledge = (body, cookie = operator) => api('/api/alarm-acknowledgements', cookie, 'POST', body);
    const opened = await counts('?subsystem=' + subsystem, operator);
    // 視窗開啟後才發生的警報
    const [late] = await raise(database, [{ level: '重大', raised: at(20000) }]);
    assert.equal((await acknowledge({ subsystem, level: 'unknown', through: opened.through })).status, 400);
    assert.equal((await acknowledge({ subsystem })).status, 400, '必須指定截至時間');
    let response = await acknowledge({ subsystem, level: '提示', through: opened.through });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { acknowledged: 4 });
    assert.deepEqual(summary(await counts()).一般, [154, 154], '只確認篩選範圍');
    response = await acknowledge({ through: opened.through });
    assert.deepEqual(await response.json(), { acknowledged: 90 + 154 }, '已被他人確認的不計入');
    const { rows } = await database.query(
      'SELECT id, acknowledged_by FROM scada_alarm_events WHERE id = ANY($1)', [[own[95], own[0], ids.at(-1), late]]);
    const by = Object.fromEntries(rows.map(row => [row.id, row.acknowledged_by]));
    assert.deepEqual([by[own[95]], by[own[0]], by[ids.at(-1)], by[late]], ['someone', accounts.operator, null, null]);
    assert.deepEqual(summary(await counts()), { 重大: [1, 1], 一般: [153, 0], 提示: [5, 0] },
      '仍在觸發的留在清單，已復歸的離開');
    await delay(500);
    const pushed = socket.messages.map(({ target }) => target);
    assert.equal(pushed.filter(target => target === 'AlarmsAcknowledged').length, 2, '每次全部確認只通知一次');
    assert.ok(!pushed.includes('AlarmEvent'), '不逐則推送');
    const log = await json(`/api/operation-log?from=${encodeURIComponent(at(0))}&action=alarm.acknowledge-all`);
    const entries = log.items.filter(item => item.actor === accounts.operator && item.result === 'success');
    assert.deepEqual(entries.map(item => [item.target, item.detail]),
      [['全部警報', '244 則'], ['停管警報', '提示 4 則']]);
    console.log('PASS: live-alarms / acknowledge all keeps the scope, the cut-off time and one record');

    // 權限
    const viewer = await signIn(accounts.viewer, 'viewer');
    assert.equal((await acknowledge({ through: at(30000) }, viewer)).status, 403, '沒有控制權限');
    assert.equal((await fetch(url + '/api/alarm-acknowledgements', { method: 'POST' })).status, 401);
    assert.deepEqual(summary(await counts()).重大, [1, 1]);
    console.log('PASS: live-alarms / acknowledge all needs control permission');
  } finally {
    sockets.forEach(socket => socket.close());
    await role(builtIn);
    for (const username of Object.values(accounts)) await api('/api/accounts/' + username, administrator, 'DELETE');
    await clear();
    for (const id of [subsystem, other]) {
      const row = previous.find(item => item.id === id);
      if (row) await database.query('UPDATE scada_site_subsystems SET enabled = $2 WHERE id = $1', [id, row.enabled]);
      else await database.query('DELETE FROM scada_site_subsystems WHERE id = $1', [id]);
    }
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = { name: 'live-alarms', order: 305, run };
