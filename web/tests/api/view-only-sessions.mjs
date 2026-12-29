import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { addConnection, addModule } from './modbus-slave.mjs';
import { openSocket } from './page-subscriptions.mjs';
import { insertAlarmRule } from './point-fixtures.mjs';
import { roleBody, unthrottled } from './role-fixtures.mjs';

const lifetimeSeconds = 10;
const password = 'ViewOnlyWatch2026!';
const accounts = { engineer: 'view-engineer', operator: 'view-operator', removed: 'view-removed' };

/** 僅供查看的工作階段能呼叫的全部端點；新增放行項目時這裡與 AllowViewingTests 要一起改。 */
const viewable = [
  'GET /api/alarm-counts',
  'GET /api/alarm-groups',
  'GET /api/alarm-reactions',
  'GET /api/alarms',
  'GET /api/alarms/{id}',
  'GET /api/billing-usages/{kind}',
  'GET /api/cameras',
  'GET /api/cameras/{id}/{asset}',
  'GET /api/capabilities',
  'GET /api/communication-status',
  'GET /api/control-groups',
  'GET /api/control-groups/{id}',
  'GET /api/control/interlock-switch',
  'GET /api/control/interlocks',
  'GET /api/control/interlocks/{id}',
  'GET /api/control/schedules',
  'GET /api/control/schedules/{id}',
  'GET /api/control/schedules/{id}/occurrences',
  'GET /api/control/targets/{pointId}/history',
  'GET /api/control/targets',
  'GET /api/elevator-cameras',
  'GET /api/meter-card-orders/{kind}',
  'GET /api/meter-comparisons/{kind}',
  'GET /api/meter-sampling-defaults',
  'GET /api/meter-period-usages',
  'GET /api/meter-usages',
  'GET /api/meters',
  'GET /api/meters/{id}',
  'GET /api/meters/{id}/history',
  'GET /api/control-conflicts',
  'GET /api/operation-log',
  'GET /api/points/{pointId}/history',
  'GET /api/points/{pointId}/trend',
  'GET /api/reports/{period}/{date}',
  'GET /api/recorded-points',
  'GET /api/run-status',
  'GET /api/screens/{screen}/snapshot',
  'GET /api/sessions/current',
  'GET /api/site/configuration',
  'GET /api/site/plans/{id}',
  'GET /api/subsystem-graphics/{subsystemId}/pages/{pageId}',
  'GET /api/subsystem-graphics/{subsystemId}/pages/{pageId}/board',
  'GET /api/subsystem-graphics/{subsystemId}/settings',
  'GET /api/tariff-plans',
  'GET /api/tariff-settings/{kind}',
  'GET /api/virtual-buttons',
  'GET /api/virtual-buttons/{id}',
  'GET /api/virtual-meters',
  'GET /api/virtual-meters/{id}',
  'GET /api/virtual-meters/{id}/history',
];
/** 本來就不需登入的端點（登入本身與初始密碼更換）。 */
const anonymous = ['GET /api/health', 'GET /api/visitor-access', 'POST /api/sessions', 'POST /api/visitor-sessions',
  'PUT /api/sessions/current/password'];

const client = url => (path, cookie, method = 'GET', body) => fetch(url + path, {
  method,
  headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});

async function signIn(api, username, cookie) {
  const response = await unthrottled(() => api('/api/sessions', cookie, 'POST', { username, password }));
  assert.equal(response.status, 204, `${username} 登入`);
  return response.headers.get('set-cookie').split(';')[0];
}

async function expired(response, label) {
  assert.equal(response.status, 401, label);
  assert.equal((await response.json()).code, 'sessionExpired', label);
}

async function prepare({ url, client: database, administrator, shared }) {
  const api = client(url);
  const subsystem = 'ventilation';
  await database.query(
    `INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0)
     ON CONFLICT (id) DO UPDATE SET enabled = true`, [subsystem]);
  const page = crypto.randomUUID();
  await database.query('INSERT INTO scada_site_pages (id, name, sort_order) VALUES ($1, $2, 0)', [page, 'view-only-page']);
  await database.query('INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', [subsystem, page]);
  const equipment = crypto.randomUUID();
  assert.equal((await api('/api/equipment', administrator, 'POST',
    { id: equipment, name: 'AHU-view-only', subsystemId: subsystem, pageId: page })).status, 201);
  const { rows: [device] } = await database.query(`
    INSERT INTO scada_devices (category_code, name, protocol)
    VALUES ('ventilation', 'Simulated view-only panel', 'simulation') RETURNING id`);
  const address = crypto.randomUUID();
  const { rows: [point] } = await database.query(`
    WITH new_point AS (
      INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, 'view-only-fault', true) RETURNING id
    )
    INSERT INTO scada_point_bindings (point_id, address)
    SELECT id, $2 FROM new_point RETURNING point_id`, [device.id, address]);
  await database.query(
    `INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
     VALUES ($1, $2, 0, '', '', '')`, [point.point_id, equipment]);
  await insertAlarmRule(database, { name: '僅供查看故障', category: 'ventilation',
    sources: [{ pointId: point.point_id, activeValue: 1 }] });
  const module = await addModule(database, await addConnection(database, 64999), 1, '僅供查看診斷模組', []);

  assert.equal((await api('/api/roles/view-watch', administrator, 'PUT', roleBody('View watch',
    { subsystems: [{ id: subsystem, actions: ['view', 'controlStart'] }] }))).status, 200);
  for (const [key, username] of Object.entries(accounts)) {
    assert.equal((await api('/api/accounts', administrator, 'POST',
      { username, password, role: key === 'engineer' ? 'engineer' : 'view-watch' })).status, 201);
  }
  shared.viewOnly = { page: `page:${subsystem}:${page}`, pointId: point.point_id, address, module: module.id };
}

async function verify({ url, client: database, shared }) {
  const api = client(url);
  const { page, pointId, address, module } = shared.viewOnly;
  const sockets = [];
  const connect = async cookie => {
    const socket = await openSocket(url, cookie);
    sockets.push(socket);
    return socket;
  };
  const closed = socket => Promise.race([socket.closed.then(() => true), delay(45_000, false, { ref: false })]);
  const diagnostic = 'diagnostic:' + module;
  try {
    const operator = await signIn(api, accounts.operator);
    const engineer = await signIn(api, accounts.engineer);
    const removed = await signIn(api, accounts.removed);
    const idle = await signIn(api, accounts.operator);
    const screen = await connect(operator);
    const engineering = await connect(engineer);
    const orphan = await connect(removed);
    assert.equal((await screen.call('SubscribeScreen', page)).error, undefined);
    assert.equal((await engineering.call('SubscribeScreen', diagnostic)).error, undefined);
    const current = await (await api('/api/sessions/current', operator)).json();
    assert.equal(current.viewOnly, false);
    assert.ok(current.expiresInSeconds > 0 && current.expiresInSeconds <= lifetimeSeconds);

    await delay(lifetimeSeconds * 1000 + 500);

    // 到期後：開著的畫面只能查看
    const after = await (await api('/api/sessions/current', operator)).json();
    assert.deepEqual([after.viewOnly, after.expiresInSeconds, after.username], [true, 0, accounts.operator]);
    const snapshot = await api(`/api/screens/${page}/snapshot`, operator);
    assert.equal(snapshot.status, 200);
    await expired(await api(`/api/screens/${page}/snapshot`, idle), '到期時沒有開著畫面的登入直接結束');
    await expired(await api(`/api/points/${pointId}/commands`, operator, 'POST', { kind: 'control', value: 1 }), '控制');
    await expired(await api('/api/exports', operator, 'POST', { content: 'alarm-history', format: 'csv', rows: 1 }), '匯出紀錄');
    assert.equal((await screen.call('SubscribeScreen', page)).error, undefined, '到期後仍可改訂閱畫面');
    assert.ok((await screen.call('SubscribePage', 'demo-fan')).error, '沒有標示的即時介面方法拒絕');
    assert.ok((await engineering.call('SubscribeScreen', diagnostic)).error, '到期的工程人員不能訂閱診斷');

    // 到期後仍收到推送；警報不能確認
    const watcher = await signIn(api, accounts.engineer);
    assert.equal((await api('/api/simulator/' + address, watcher, 'PUT', { value: 1 })).status, 204);
    const pushed = await screen.wait(frame => frame.target === 'ScreenPointSamplesChanged'
      && frame.arguments[0].changes.some(change => change.pointId === pointId && change.value === 1));
    assert.ok(pushed);
    const alarm = (await screen.wait(frame => frame.target === 'AlarmEvent')).arguments[0];
    const event = { id: alarm.id };
    await expired(await api(`/api/alarms/${event.id}/acknowledgement`, operator, 'PUT'), '確認警報');
    const live = await (await api('/api/alarms?state=active', operator)).text();
    assert.ok(live.includes(event.id));

    console.log('PASS: always-on-monitoring / 值班螢幕超過 8 小時：繼續更新，不能確認警報');

    // 逐一呼叫全部端點：清單以外一律以 sessionExpired 拒絕（用權限最高的工程人員驗證）
    const document = JSON.parse(await readFile(new URL('../../openapi/scada.json', import.meta.url), 'utf8'));
    const allowed = [];
    for (const [path, operations] of Object.entries(document.paths)) {
      for (const method of Object.keys(operations)) {
        const name = `${method.toUpperCase()} ${path}`;
        if (name === 'DELETE /api/sessions/current') continue;
        const target = path.replace('{subsystemId}', 'ventilation').replace('{screen}', 'overview')
          .replace('{slug}', 'demo-fan').replace('{camera}', 'gate-camera').replace(/\{[^}]+\}/g, crypto.randomUUID());
        const response = await api(target, engineer, method.toUpperCase(),
          method === 'get' || method === 'delete' ? undefined : {});
        const body = await response.text();
        if (!(response.status === 401 && body.includes('sessionExpired'))) allowed.push(name);
      }
    }
    assert.deepEqual(allowed.sort(), [...viewable, ...anonymous].sort());
    // 規格 trial-renewal「登入已到期」：再次啟用試用須先重新登入
    await expired(await api('/api/trials', operator, 'POST'), '到期後不能再次啟用試用');

    console.log('PASS: always-on-monitoring / 到期後直接呼叫控制 API：清單以外的端點一律拒絕');

    // 連線中斷後在寬限時間內可重新連上
    screen.close();
    const again = await connect(operator);
    assert.equal((await again.call('SubscribeScreen', 'overview')).error, undefined);

    // 帳號移除：畫面中斷、工作階段結束
    await database.query('DELETE FROM scada_accounts WHERE username = $1', [accounts.removed]);
    assert.ok(await closed(orphan), '帳號移除後中斷連線');
    assert.equal((await api('/api/sessions/current', removed)).status, 401);

    console.log('PASS: always-on-monitoring / 帳號移除後中斷畫面');

    // 重新登入結束原本僅供查看的工作階段；登出立即結束
    await signIn(api, accounts.operator, operator);
    assert.ok(await closed(again), '重新登入後舊連線中斷');
    await expired(await api(`/api/screens/${page}/snapshot`, operator), '舊的僅供查看已結束');
    assert.equal((await api('/api/sessions/current', engineer, 'DELETE')).status, 204);
    assert.ok(await closed(engineering), '登出後中斷連線');
    assert.equal((await api('/api/sessions/current', engineer)).status, 401);

    // 到期只記一筆逾時，時間是實際到期時間
    let audit = [];
    for (let attempt = 0; attempt < 60; attempt++) {
      ({ rows: audit } = await database.query(
        `SELECT operation, occurred_at FROM scada_audit_events
         WHERE actor = $1 AND operation LIKE 'session.%' ORDER BY occurred_at`, [accounts.operator]));
      if (audit.filter(item => item.operation === 'session.expire').length >= 2) break;
      await delay(1000);
    }
    const count = operation => audit.filter(item => item.operation === operation).length;
    // 三次登入中只有前兩次到期（開著畫面的與沒開畫面的）；第三次重新登入在檢查時可能也已到期。
    assert.ok(count('session.expire') >= 2 && count('session.expire') <= 3, JSON.stringify(audit));
    assert.equal(count('session.revoke'), 0);
    const first = audit.find(item => item.operation === 'session.create');
    const expiry = audit.find(item => item.operation === 'session.expire');
    assert.ok(Math.abs(expiry.occurred_at - first.occurred_at - lifetimeSeconds * 1000) < 2000, JSON.stringify(audit));
    console.log('PASS: always-on-monitoring / 重新登入、登出與逾時紀錄');
  } finally {
    for (const socket of sockets) socket.close();
  }
}

export const scenario = [{
  name: '僅供查看：準備帳號與畫面',
  order: 990,
  run: prepare,
}, {
  name: '僅供查看：登入到期後的畫面',
  seconds: 30,
  phase: 'shortSessions',
  order: 10,
  settings: { Accounts__SessionLifetimeSeconds: String(lifetimeSeconds) },
  run: verify,
}];
