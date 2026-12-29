// 訪客可查看的範圍：逐一呼叫全部端點、各放行端點的內容過濾與即時連線。
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { openSocket } from './page-subscriptions.mjs';
import { insertAlarmRule } from './point-fixtures.mjs';
import { unthrottled } from './role-fixtures.mjs';

const password = 'PublicViewStaff2026!';
const settingsPath = '/api/site/public-view';

/** 訪客能呼叫的全部端點；新增放行項目時這裡與 AllowVisitorTests 要一起改。 */
const viewable = [
  'GET /api/alarm-counts',
  'GET /api/alarm-groups',
  'GET /api/alarm-reactions',
  'GET /api/alarms',
  'GET /api/alarms/{id}',
  'GET /api/billing-usages/{kind}',
  'GET /api/control/schedules',
  'GET /api/control/schedules/{id}',
  'GET /api/control/schedules/{id}/occurrences',
  'GET /api/control/targets/{pointId}/history',
  'GET /api/control/targets',
  'GET /api/meter-card-orders/{kind}',
  'GET /api/meter-period-usages',
  'GET /api/meter-sampling-defaults',
  'GET /api/meter-usages',
  'GET /api/meters',
  'GET /api/meters/{id}',
  'GET /api/meters/{id}/history',
  'GET /api/operation-log',
  'GET /api/screens/{screen}/snapshot',
  'GET /api/site/configuration',
  'GET /api/site/plans/{id}',
  'GET /api/subsystem-graphics/{subsystemId}/pages/{pageId}',
  'GET /api/subsystem-graphics/{subsystemId}/pages/{pageId}/board',
  'GET /api/subsystem-graphics/{subsystemId}/settings',
  'GET /api/tariff-plans',
  'GET /api/tariff-settings/{kind}',
  'GET /api/virtual-meters',
  'GET /api/virtual-meters/{id}',
  'GET /api/virtual-meters/{id}/history',
];
/** 能源管理的端點：這個案場沒有開放能源子系統，訪客一律 403；開放後的內容在 energy-meters 情境驗證。 */
const energyOnly = /^GET \/api\/(billing-usages|meters|meter-usages|meter-period-usages|virtual-meters|meter-card-orders|meter-sampling-defaults|tariff-plans|tariff-settings)(\/|$)/;
/** 本來就不需登入的端點。 */
const anonymous = [
  'GET /api/health',
  // 規格 tray-icon：主機本機不需登入即可讀取主機詳細資訊
  'GET /api/host-status',
  'GET /api/visitor-access',
  'POST /api/sessions',
  'POST /api/visitor-sessions',
  'PUT /api/sessions/current/password',
];

/** 未開放子系統的內容一律帶這個字，訪客的任何回應都不得出現。 */
const secret = 'SECRET';
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const client = url => (target, cookie, method = 'GET', body) => fetch(url + target, {
  method,
  headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});

const json = async (response, status = 200) => {
  assert.equal(response.status, status, await response.clone().text());
  return response.json();
};

async function signIn(api) {
  const response = await unthrottled(() => api('/api/sessions', undefined, 'POST', { username: 'public-view-engineer', password }));
  assert.equal(response.status, 204);
  return response.headers.get('set-cookie').split(';')[0];
}

async function publish(api, engineer, subsystems, networks = [{ network: '192.168.1.0/24', excluded: false }]) {
  const { revision } = await json(await api(settingsPath, engineer));
  return json(await api(settingsPath, engineer, 'PUT', { revision, subsystems, networks }));
}

async function uploadPlan(url, cookie, name) {
  const form = new FormData();
  form.append('file', new Blob([Buffer.from(png, 'base64')], { type: 'image/png' }), name);
  const response = await fetch(url + '/api/site/plans', { method: 'POST', headers: { Cookie: cookie }, body: form });
  assert.ok(response.ok, await response.clone().text());
  return (await response.json()).id;
}

async function addArea({ url, database, api, engineer }, subsystem, label) {
  const page = crypto.randomUUID();
  const plan = await uploadPlan(url, engineer, `${label}-plan.png`);
  await database.query(
    `INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0)
     ON CONFLICT (id) DO UPDATE SET enabled = true`, [subsystem]);
  await database.query('INSERT INTO scada_site_pages (id, name, sort_order, plan_id) VALUES ($1, $2, 0, $3)',
    [page, `${label}-page`, plan]);
  await database.query('INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', [subsystem, page]);
  const equipment = crypto.randomUUID();
  assert.equal((await api('/api/equipment', engineer, 'POST',
    { id: equipment, name: `${label}-equipment`, subsystemId: subsystem, pageId: page })).status, 201);
  const { rows: [device] } = await database.query(`
    INSERT INTO scada_devices (category_code, name, protocol)
    VALUES ('ventilation', $1, 'simulation') RETURNING id`, [`${label}-device`]);
  const address = crypto.randomUUID();
  const { rows: [point] } = await database.query(`
    WITH new_point AS (
      INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $3, true) RETURNING id
    )
    INSERT INTO scada_point_bindings (point_id, address)
    SELECT id, $2 FROM new_point RETURNING point_id`, [device.id, address, `${label}-point`]);
  await database.query(
    `INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
     VALUES ($1, $2, 0, '', '', '')`, [point.point_id, equipment]);
  const rule = await insertAlarmRule(database, { name: `${label}-alarm`, category: subsystem,
    sources: [{ pointId: point.point_id, activeValue: 1 }] });
  return { subsystem, label, page, plan, equipment, point: point.point_id, address, rule };
}

async function addSchedule(database, name, points, published = true) {
  const id = crypto.randomUUID();
  const later = new Date(Date.now() + 2 * 3600 * 1000);
  const time = `${String(later.getHours()).padStart(2, '0')}:${String(later.getMinutes()).padStart(2, '0')}`;
  const definition = JSON.stringify({ name, mode: 'weekly', days: [0, 1, 2, 3, 4, 5, 6],
    targets: points.map(pointId => ({ pointId, kind: 'arming' })),
    entries: [{ time, actions: points.map((_, target) => ({ target, op: 'set', value: 1 })) }] });
  await database.query(
    `INSERT INTO scada_managed_schedules (id, revision, draft, published, enabled, effective_at)
     VALUES ($1, 1, $2, $3, $4, now())`, [id, definition, published ? definition : null, published]);
  return id;
}

async function addRecord(database, point, source, { sourceName = null, scheduleId = null, actor = 'scada', detail = null } = {}) {
  const id = crypto.randomUUID();
  await database.query(
    `INSERT INTO scada_equipment_control_audit
       (id, point_id, actor, source, target_kind, source_name, schedule_id, value, accepted_at, outcome, detail)
     VALUES ($1, $2, $3, $4, 'control', $5, $6, 1, now(), 'written', $7)`,
    [id, point, actor, source, sourceName, scheduleId, detail]);
  return id;
}

async function raise(api, engineer, area, value) {
  assert.equal((await api('/api/simulator/' + area.address, engineer, 'PUT', { value })).status, 204);
}

async function alarmsOf(api, cookie, area) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const items = await json(await api(`/api/alarms?state=active&equipmentId=${area.equipment}`, cookie));
    if (items.length) return items;
    await delay(100);
  }
  assert.fail(`${area.label} 沒有產生警報`);
}

async function prepare({ url, client: database, shared }) {
  const api = client(url);
  const engineer = await signIn(api);
  const context = { url, database, api, engineer };
  const open = await addArea(context, 'water', 'public-open');
  const closed = await addArea(context, 'safety', `${secret}-closed`);

  // 版面上混入未開放子系統的設備與點位標記
  assert.equal((await api(`/api/subsystem-graphics/water/pages/${open.page}`, engineer, 'PUT', { version: 0, lights: [],
    positions: [open, closed].flatMap(area => [{ equipmentId: area.equipment, x: 1, y: 1 },
      { equipmentId: 'point:' + area.point, x: 2, y: 2 }]) })).status, 200);

  // 開放子系統的點位總表上混入未開放的設備、點位與警報群組
  const board = crypto.randomUUID();
  await database.query(`INSERT INTO scada_site_pages (id, name, sort_order, kind) VALUES ($1, 'public-open-board', 0, 'board')`, [board]);
  await database.query(`INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ('water', $1)`, [board]);
  const items = [open, closed].flatMap(area => [{ kind: 'equipment', id: area.equipment }, { kind: 'point', id: area.point }]);
  assert.equal((await api(`/api/subsystem-graphics/water/pages/${board}/board`, engineer, 'PUT', { version: 0,
    sections: [{ id: 'all', title: 'public-open-section', items: [...items, { kind: 'group', id: `${secret}-group` }] }] })).status, 200);

  // 未開放的設備與點位也另外放到開放的平面圖頁
  await database.query(`INSERT INTO scada_equipment_placements (equipment_id, subsystem_id, page_id) VALUES ($1, 'water', $2)`,
    [closed.equipment, open.page]);
  await database.query(`INSERT INTO scada_point_placements (point_id, subsystem_id, page_id) VALUES ($1, 'water', $2)`,
    [closed.point, open.page]);

  // 開放點位的警報開關，供排程的下一次執行
  await database.query(
    `INSERT INTO scada_point_alarms (point_id, enabled, condition, threshold, text, level, arming_switch)
     VALUES ($1, true, 'above', 100, '', 1, true)`, [open.point]);

  const schedules = {
    open: await addSchedule(database, 'public-open-schedule', [open.point]),
    mixed: await addSchedule(database, `${secret}-mixed-schedule`, [open.point, closed.point]),
    closed: await addSchedule(database, `${secret}-closed-schedule`, [closed.point]),
    draft: await addSchedule(database, `${secret}-draft-schedule`, [open.point], false),
  };
  await addRecord(database, open.point, 'Manual', { actor: 'public-view-engineer', sourceName: `${secret}-button`,
    detail: `${secret}-host 10.0.0.9` });
  await addRecord(database, open.point, 'Schedule', { sourceName: `${secret}-mixed-schedule`, scheduleId: schedules.mixed });
  await addRecord(database, open.point, 'Schedule', { sourceName: 'public-open-schedule', scheduleId: schedules.open });
  await addRecord(database, open.point, 'Interlock', { sourceName: `${secret}-interlock` });
  await addRecord(database, closed.point, 'Manual', { actor: `${secret}-operator` });

  await raise(api, engineer, open, 1);
  await raise(api, engineer, closed, 1);
  const [openAlarm] = await alarmsOf(api, engineer, open);
  const [closedAlarm] = await alarmsOf(api, engineer, closed);
  assert.equal((await api(`/api/alarms/${openAlarm.id}/acknowledgement`, engineer, 'PUT')).status, 204);
  shared.publicView = { open, closed, board, schedules, openAlarm: openAlarm.id, closedAlarm: closedAlarm.id };
}

async function verifyEndpoints({ url, shared }) {
  const api = client(url);
  const engineer = await signIn(api);
  const { open, board, schedules, openAlarm } = shared.publicView;
  await publish(api, engineer, ['water']);

  const ids = { '/api/alarms/{id}': openAlarm, '/api/control/schedules/{id}': schedules.open,
    '/api/control/schedules/{id}/occurrences': schedules.open, '/api/site/plans/{id}': open.plan };
  const document = JSON.parse(await readFile(new URL('../../openapi/scada.json', import.meta.url), 'utf8'));
  const reached = [];
  for (const [path, operations] of Object.entries(document.paths)) {
    for (const method of Object.keys(operations)) {
      const name = `${method.toUpperCase()} ${path}`;
      const target = path.replace('{subsystemId}', 'water').replace('{screen}', `page:water:${open.page}`)
        .replace('{pageId}', path.endsWith('/board') ? board : open.page).replace('{pointId}', open.point).replace('{slug}', 'demo-fan')
        .replace('{id}', ids[path] ?? crypto.randomUUID()).replace(/\{[^}]+\}/g, crypto.randomUUID());
      const response = await api(target, undefined, method.toUpperCase(),
        method === 'get' || method === 'delete' ? undefined : {});
      const body = await response.text();
      if (anonymous.includes(name)) reached.push(name);
      else if (response.status !== 401) {
        assert.equal(response.status, energyOnly.test(name) ? 403 : 200, `${name} ${body}`);
        reached.push(name);
      }
    }
  }
  assert.deepEqual(reached.sort(), [...viewable, ...anonymous].sort());
  assert.equal((await api('/hubs/realtime/negotiate?negotiateVersion=1', undefined, 'POST')).status, 200);
  console.log('PASS: always-on-monitoring / 訪客直接呼叫 API：清單以外的端點一律拒絕');
}

async function verifyContent({ url, shared }) {
  const api = client(url);
  const engineer = await signIn(api);
  const { open, closed, board, schedules, openAlarm, closedAlarm } = shared.publicView;
  /** 以訪客身分讀取；回應不得含有未開放子系統的任何內容。 */
  const read = async (path, status = 200) => {
    const response = await api(path);
    const text = await response.text();
    assert.equal(response.status, status, `${path} ${text}`);
    for (const leak of [secret, closed.equipment, closed.point, closed.page, closed.plan])
      assert.ok(!text.includes(leak), `${path} 洩漏 ${leak}: ${text}`);
    return text && JSON.parse(text);
  };

  const site = await read('/api/site/configuration');
  assert.deepEqual(site.subsystems.map(item => item.id), ['water']);
  assert.ok(site.pages.some(page => page.id === open.page));
  assert.ok(site.plans.some(plan => plan.id === open.plan));
  assert.equal((await api(`/api/site/plans/${open.plan}`)).status, 200);
  assert.equal((await api(`/api/site/plans/${closed.plan}`)).status, 404);
  console.log('PASS: always-on-monitoring / 案場配置與平面圖只回開放的子系統');

  const overview = await read('/api/screens/overview/snapshot');
  assert.deepEqual(overview.subsystems.map(item => item.id), ['water']);
  const snapshot = await read(`/api/screens/page:water:${open.page}/snapshot`);
  assert.deepEqual(snapshot.equipment.map(item => item.id), [open.equipment]);
  assert.ok(snapshot.arming.every(item => item.next === null));
  await read(`/api/screens/page:safety:${closed.page}/snapshot`, 403);
  assert.deepEqual((await read(`/api/screens/page:water:${board}/snapshot`)).equipment.map(item => item.id), [open.equipment]);
  const staff = await json(await api(`/api/screens/page:water:${open.page}/snapshot`, engineer));
  assert.ok(staff.equipment.some(item => item.id === closed.equipment), '登入後看得到另外放置的設備');
  const layout = await read(`/api/subsystem-graphics/water/pages/${open.page}`);
  assert.deepEqual(layout.positions.map(item => item.equipmentId).sort(),
    [open.equipment, 'point:' + open.point].sort());
  const boardContent = await read(`/api/subsystem-graphics/water/pages/${board}/board`);
  assert.deepEqual(boardContent.sections[0].items.map(item => item.id), [open.equipment, open.point]);
  await read('/api/subsystem-graphics/water/settings');
  await read(`/api/subsystem-graphics/safety/pages/${closed.page}`, 403);
  await read('/api/subsystem-graphics/safety/settings', 403);
  console.log('PASS: always-on-monitoring / 圖控、快照與總覽只回開放的子系統');

  for (const path of ['/api/alarms?state=active', '/api/alarms?limit=1000']) {
    const alarms = await read(path);
    assert.ok(alarms.some(item => item.id === openAlarm), path);
    assert.ok(alarms.every(item => item.subsystemId === 'water'), path);
    assert.ok(alarms.every(item => item.acknowledgedBy === null && item.pagePath === null && !('rule' in item)), path);
  }
  assert.deepEqual(await read('/api/alarms?subsystem=safety'), []);
  assert.equal((await read(`/api/alarms/${openAlarm}`)).playlistPath, null);
  await read(`/api/alarms/${closedAlarm}`, 404);
  assert.equal((await api('/api/exports', undefined, 'POST', { content: 'alarm-history', format: 'csv', rows: 1 })).status, 401);
  await read('/api/alarm-reactions');
  console.log('PASS: always-on-monitoring / 開放子系統發生警報：只顯示開放子系統的警報，不能匯出');

  const list = await read('/api/control/schedules');
  assert.deepEqual(list.map(item => item.id), [schedules.open]);
  assert.equal(list[0].hasUnpublishedChanges, false);
  await read(`/api/control/schedules/${schedules.open}`);
  await read(`/api/control/schedules/${schedules.open}/occurrences`);
  for (const id of [schedules.mixed, schedules.closed, schedules.draft]) {
    await read(`/api/control/schedules/${id}`, id === schedules.draft ? 404 : 403);
    await read(`/api/control/schedules/${id}/occurrences`, id === schedules.draft ? 404 : 403);
  }
  console.log('PASS: always-on-monitoring / 排程涵蓋未開放的設備：整筆不顯示');

  const history = await read(`/api/control/targets/${open.point}/history`);
  assert.deepEqual(history.map(item => item.name).sort(),
    [null, null, 'public-open-schedule', 'public-view-engineer'].sort());
  await read(`/api/control/targets/${open.point}/history?kind=arming`);
  // 未開放子系統的點位不列入
  const [summary, ...hidden] = await read(`/api/control/targets?kind=arming&pointId=${open.point}&pointId=${closed.point}`);
  assert.deepEqual(hidden, []);
  assert.equal(summary.pointId, open.point);
  assert.equal(summary.next.scheduleId, schedules.open);
  await read(`/api/control/targets/${closed.point}/history`, 403);

  const log = await read('/api/operation-log?limit=200');
  assert.ok(log.items.length >= 4);
  assert.ok(log.items.every(item => item.subsystemId === 'water' && ['control', 'arming'].includes(item.action)
    && item.detail === null), JSON.stringify(log.items));
  assert.deepEqual([...new Set(log.items.map(item => item.actor))].sort(),
    ['public-open-schedule', 'public-view-engineer', '排程', '連動'].sort());
  assert.deepEqual((await read('/api/operation-log?subsystem=safety')).items, []);
  console.log('PASS: always-on-monitoring / 控制紀錄只回開放子系統的控制，不含排程與連動名稱');

  // 帳號登入後以帳號權限為準
  const all = await json(await api('/api/site/configuration', engineer));
  assert.ok(all.subsystems.some(item => item.id === 'safety'));
  assert.equal((await api(`/api/alarms/${closedAlarm}`, engineer)).status, 200);
  console.log('PASS: always-on-monitoring / 登入後以帳號權限為準');
}

async function verifyRealtime({ url, client: database, shared }) {
  const api = client(url);
  const engineer = await signIn(api);
  const { open, closed } = shared.publicView;
  const screen = `page:water:${open.page}`;
  const sockets = [];
  const connect = async () => {
    const socket = await openSocket(url, '');
    sockets.push(socket);
    return socket;
  };
  const isClosed = socket => Promise.race([socket.closed.then(() => true), delay(10_000, false, { ref: false })]);
  const refused = async () =>
    (await api('/hubs/realtime/negotiate?negotiateVersion=1', undefined, 'POST')).status === 401;
  const framesOf = socket => JSON.stringify(socket.messages);
  try {
    await publish(api, engineer, ['water']);
    const visitor = await connect();
    assert.ok((await visitor.call('SubscribeScreen', `page:safety:${closed.page}`)).error, '未開放的頁面');
    assert.ok((await visitor.call('SubscribeScreen', 'diagnostic:' + crypto.randomUUID())).error, '工程診斷');
    assert.ok((await visitor.call('SubscribePage', 'demo-fan')).error, '沒有標示的方法');
    assert.equal((await visitor.call('SubscribeScreen', screen)).error, undefined);
    await raise(api, engineer, closed, 0);
    await raise(api, engineer, open, 0);
    await visitor.wait(frame => frame.target === 'ScreenPointSamplesChanged'
      && frame.arguments[0].changes.some(change => change.pointId === open.point));
    await delay(1000);
    await raise(api, engineer, closed, 1);
    await raise(api, engineer, open, 1);
    const { arguments: [alarm] } = await visitor.wait(frame => frame.target === 'AlarmEvent'
      && frame.arguments[0].change === 'raised');
    assert.equal(alarm.subsystemId, 'water');
    await delay(1500);
    for (const leak of [secret, closed.point, closed.page]) assert.ok(!framesOf(visitor).includes(leak), framesOf(visitor));
    console.log('PASS: always-on-monitoring / 訪客訂閱未開放的頁面：訂閱失敗，只收到開放子系統的推送');

    // 取消開放：立即中斷
    await publish(api, engineer, ['safety']);
    assert.ok(await isClosed(visitor), '取消開放後中斷');
    const again = await connect();
    assert.ok((await again.call('SubscribeScreen', screen)).error);
    await publish(api, engineer, []);
    assert.ok(await isClosed(again));
    assert.ok(await refused());
    assert.equal((await api(`/api/screens/${screen}/snapshot`)).status, 401);
    console.log('PASS: always-on-monitoring / 取消開放：停止收到資料並要求登入');

    await publish(api, engineer, ['water']);
    const lan = await connect();
    await publish(api, engineer, ['water'], []);
    assert.ok(await isClosed(lan), '移除網段後中斷');
    assert.ok(await refused());
    console.log('PASS: always-on-monitoring / 移除內部網段後中斷訪客連線');

    // 不經設定 API 的變更也在下一次推送前生效
    await publish(api, engineer, ['water']);
    const watching = await connect();
    assert.equal((await watching.call('SubscribeScreen', screen)).error, undefined);
    await database.query(`UPDATE scada_site_subsystems SET public_view = false WHERE id = 'water'`);
    watching.messages.length = 0;
    await raise(api, engineer, open, 0);
    assert.ok(await isClosed(watching), '下一次推送前中斷');
    assert.ok(!framesOf(watching).includes(open.point), framesOf(watching));
    console.log('PASS: always-on-monitoring / 下一次推送前重新判斷訪客');

    // 連線數上限
    await publish(api, engineer, ['water']);
    const many = [];
    for (let index = 0; index < 21; index++) many.push(await connect().catch(() => null));
    // 超出上限的連線由伺服器立即中斷，之後的呼叫不會有回應
    const survives = await Promise.all(many.map(socket => socket
      ? socket.call('UnsubscribeScreen').then(() => true, () => false) : false));
    assert.equal(survives.filter(Boolean).length, 20, JSON.stringify(survives));
    console.log('PASS: always-on-monitoring / 訪客即時連線數有上限');
  } finally {
    for (const socket of sockets) socket.close();
    await publish(api, engineer, [], []);
    await raise(api, engineer, open, 0);
    await raise(api, engineer, closed, 0);
  }
}

/** 規格 alarm-groups：訪客只讀得到成員全部屬於已公開子系統的群組。 */
async function verifyGroups({ url, shared }) {
  const api = client(url);
  const engineer = await signIn(api);
  const { open, closed } = shared.publicView;
  const path = '/api/alarm-groups';
  await publish(api, engineer, ['water']);
  const before = await json(await api(path, engineer));
  const group = (name, pageId, ...areas) => ({ id: crypto.randomUUID(), name, level: '重大', pageId, category: null, icon: null,
    members: areas.map(area => ({ pointId: area.point, code: null })) });
  const save = async groups => json(await api(path, engineer, 'PUT',
    { revision: (await json(await api(path, engineer))).revision, groups }));
  const visitorGroups = async () => {
    const response = await api(path);
    const text = await response.text();
    assert.equal(response.status, 200, text);
    for (const leak of [secret, closed.point, closed.page]) assert.ok(!text.includes(leak), `${path} 洩漏 ${leak}: ${text}`);
    return JSON.parse(text).groups;
  };
  try {
    const visible = group('公開群組', open.page, open);
    await save([...before.groups, visible]);
    assert.deepEqual((await visitorGroups()).filter(item => item.id === visible.id).map(item => item.name), ['公開群組']);
    await save([...before.groups, group(secret + ' 未公開群組', closed.page, closed)]);
    await visitorGroups();
    await save([...before.groups, group(secret + ' 跨子系統群組', closed.page, open, closed)]);
    await visitorGroups();
    console.log('PASS: alarm-groups / 訪客只讀得到成員全部公開的群組');
  } finally {
    await save(before.groups);
  }
}

export const scenario = [
  { name: '訪客範圍：準備', needs: ['免登入查看：設定'], order: 1020, run: prepare },
  { name: '訪客範圍：端點清單', order: 1030, run: verifyEndpoints },
  { name: '訪客範圍：內容過濾', order: 1040, run: verifyContent },
  { name: '訪客範圍：即時連線', seconds: 20, order: 1050, run: verifyRealtime },
  { name: '訪客範圍：警報群組', order: 1055, run: verifyGroups },
];
