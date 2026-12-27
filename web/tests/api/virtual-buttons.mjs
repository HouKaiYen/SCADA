import assert from 'node:assert/strict';
import { once } from 'node:events';
import { startSlave } from './equipment-control-points.mjs';
import { addConnection, addModule, closedPort } from './modbus-slave.mjs';
import { createSubsystemGraphic, roleBody } from './role-fixtures.mjs';
import { entry, nextMinute, siteTime } from './schedule-fixtures.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const password = 'VirtualButton2026!';

// 規格 virtual-buttons、control-groups：管理、權限、按下、群組套用、點位刪除與排程。
async function verifyVirtualButtons(client, url, administrator) {
  const send = (method, path, body, cookie = administrator) => fetch(url + path, {
    method, headers: { ...(cookie ? { Cookie: cookie } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const ok = async (response, status = 200) => {
    assert.equal(response.status, status, await response.clone().text());
    return response.json();
  };
  const read = async (path, cookie) => ok(await send('GET', path, undefined, cookie));
  const status = async (expected, response) =>
    assert.equal(response.status, expected, await response.clone().text());
  async function until(check, message, attempts = 300) {
    for (let attempt = 0; attempt < attempts; attempt++) {
      const result = await check();
      if (result) return result;
      await sleep(100);
    }
    return assert.fail(message);
  }

  /** 連同模組與位址一起移除，留下的失聯連線會拖慢後面情境的採集。 */
  async function removeConnections(connections) {
    const { rows } = await client.query(
      'SELECT device_id FROM scada_modbus_devices WHERE connection_id = ANY($1::uuid[])', [connections]);
    for (const row of rows) await status(204, await send('DELETE', '/api/acquisition/modules/' + row.device_id));
    for (const connection of connections)
      await status(204, await send('DELETE', '/api/acquisition/connections/' + connection));
  }

  const slave = startSlave();
  await once(slave.server, 'listening');
  const pageA = await createSubsystemGraphic(client, 'lighting');
  const pageB = await createSubsystemGraphic(client, 'lighting');
  const cleanup = [];
  // 設備、群組與連線，最後才移除
  const fixtures = [];
  try {
    // 設備：A 為可寫入的開關、0–255 無段調光與 2700–6500K 無段色溫；B 在沒有服務的連線上，寫入一定失敗
    const link = await addConnection(client, slave.server.address().port, 500);
    const dead = await addConnection(client, await closedPort());
    fixtures.push(() => removeConnections([link, dead]));
    const { rows: [module] } = await client.query(`
      WITH device AS (
        INSERT INTO scada_devices (category_code, name, protocol) VALUES ('lighting', 'VB-IO', 'modbus') RETURNING id
      ), settings AS (
        INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id) SELECT id, $1, 'tcp', 1 FROM device
      ) SELECT id FROM device`, [link]);
    const address = {};
    for (const [key, area, number] of [['sw', 'coil', 0], ['dim', 'holdingRegister', 0], ['temp', 'holdingRegister', 1]]) {
      const { rows: [point] } = await client.query(`
        WITH point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
        INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, $3, $4 FROM point RETURNING point_id`,
      [module.id, 'VB ' + key, area, number]);
      address[key] = point.point_id;
    }
    const broken = await addModule(client, dead, 1, 'VB-DEAD', [0], false);
    const lamp = crypto.randomUUID();
    const offline = crypto.randomUUID();
    fixtures.push(async () => {
      for (const equipment of [lamp, offline]) await send('DELETE', '/api/equipment/' + equipment);
    });
    for (const [id, name] of [[lamp, 'A 燈'], [offline, 'B 燈']])
      await status(201, await send('POST', '/api/equipment', { id, name, subsystemId: 'lighting', pageId: pageA.pageId }));
    const id = { sw: crypto.randomUUID(), dim: crypto.randomUUID(), temp: crypto.randomUUID(), off: crypto.randomUUID() };
    const control = { writable: true, feedbackTimeoutMs: 5000 };
    await status(200, await send('PUT', `/api/equipment/${lamp}/points`, {
      revision: 0, runPointId: null, cardRows: [],
      points: [
        { id: id.sw, name: '開關', addressId: address.sw, decode: { mode: 'direct' }, ...control },
        { id: id.dim, name: '調光', addressId: address.dim, decode: { mode: 'registers', format: 'uint16' }, ...control },
        { id: id.temp, name: '色溫', addressId: address.temp, decode: { mode: 'registers', format: 'uint16' }, ...control },
      ],
      lighting: { switchPointId: id.sw, dimmer: { mode: 'stepless', pointId: id.dim, min: 0, max: 255 },
        colorTemp: { mode: 'stepless', pointId: id.temp, min: 0, max: 100, kelvinMin: 2700, kelvinMax: 6500 } },
    }));
    const offPoints = revision => send('PUT', `/api/equipment/${offline}/points`, {
      revision, runPointId: null, cardRows: [],
      points: revision === 0
        ? [{ id: id.off, name: '開關', addressId: broken.points[0],
          decode: { mode: 'registers', format: 'uint16' }, ...control }]
        : [],
    });
    await status(200, await offPoints(0));

    // 角色：唯讀與可控制照明
    const signIn = async account => {
      for (let attempt = 0; attempt < 40; attempt++) {
        const response = await send('POST', '/api/sessions', account, '');
        if (response.status !== 429) {
          assert.equal(response.status, 204);
          return response.headers.get('set-cookie').split(';')[0];
        }
        await sleep(2000);
      }
      return assert.fail('登入次數限制');
    };
    const createUser = async (username, actions) => {
      const role = username + '-role';
      await status(200, await send('PUT', '/api/roles/' + role,
        roleBody(username, { subsystems: [{ id: 'lighting', actions }] })));
      await status(201, await send('POST', '/api/accounts', { username, password, role: 'viewer' }));
      await status(200, await send('PUT', `/api/accounts/${username}/role`, { roleId: role }));
      return signIn({ username, password });
    };
    const viewer = await createUser('vbutton-viewer', ['view']);
    const operator = await createUser('vbutton-operator', ['view', 'controlStart', 'schedulePublish', 'scheduleTime',
      'scheduleTargets']);

    // 建立按鍵：共用、專屬頁面、開關型
    const ids = () => crypto.randomUUID();
    const button = { all: ids(), meeting: ids(), toggle: ids(), loopC: ids(), loopD: ids(), lonely: ids() };
    fixtures.push(() => client.query('DELETE FROM scada_virtual_buttons WHERE id = ANY($1::uuid[])', [Object.values(button)]));
    const buttonPath = key => '/api/virtual-buttons/' + button[key];
    const shared = { scope: 'subsystem' };
    const save = (key, name, extra = {}, cookie) => send('PUT', buttonPath(key),
      { revision: 0, name, kind: 'button', subsystemId: 'lighting', placement: shared, ...extra }, cookie);
    await status(401, await save('all', '全棟全開', {}, ''));
    await status(403, await save('all', '全棟全開', {}, operator));
    const created = await ok(await save('all', '全棟全開'));
    assert.deepEqual([created.revision, created.name, created.kind, created.subsystemId, created.placement, created.state],
      [1, '全棟全開', 'button', 'lighting', { scope: 'subsystem', pageId: null }, 0]);
    const duplicate = await ok(await save('meeting', '全棟全開'), 409);
    assert.equal(duplicate.code, 'nameTaken');
    assert.ok(duplicate.detail.includes('同一子系統已有同名按鍵'), duplicate.detail);
    await status(400, await save('meeting', '會議', { placement: { scope: 'page', pageId: ids() } }));
    await ok(await save('meeting', '會議', { placement: { scope: 'page', pageId: pageA.pageId } }));
    await ok(await save('toggle', '走道', { kind: 'switch' }));
    await ok(await save('loopC', '連鎖甲'));
    await ok(await save('loopD', '連鎖乙'));
    await ok(await save('lonely', '沒人用'));
    await status(409, await save('lonely', '沒人用'));
    console.log('PASS: virtual-buttons / shared and page buttons, duplicate name per subsystem is refused');

    // 控制群組：成員值保存與讀回
    const group = ids();
    fixtures.push(() => client.query('DELETE FROM scada_control_groups WHERE id = $1', [group]));
    const groupPath = '/api/control-groups/' + group;
    const members = [{ pointId: id.sw, value: 1 }, { pointId: id.dim, value: 50 },
      { pointId: id.temp, value: 4600 }, { pointId: id.off, value: 1 }];
    const saveGroup = (path, revision, name, list, cookie) =>
      send('PUT', path, { revision, name, members: list }, cookie);
    await status(403, await saveGroup(groupPath, 0, '會議', members, operator));
    await status(400, await saveGroup(groupPath, 0, '會議', [{ pointId: ids(), value: 1 }]));
    await status(400, await saveGroup(groupPath, 0, '會議', [{ pointId: id.dim, value: 101 }]));
    await status(400, await saveGroup(groupPath, 0, '會議', [{ pointId: id.temp, value: 7000 }]));
    await status(400, await saveGroup(groupPath, 0, '會議', [members[0], members[0]]));
    await ok(await saveGroup(groupPath, 0, '會議', members));
    const stored = await read(groupPath);
    assert.deepEqual(stored.members.map(item => [item.pointId, item.value, item.equipmentName, item.pointName, item.valid]), [
      [id.sw, 1, 'A 燈', '開關', true], [id.dim, 50, 'A 燈', '調光', true],
      [id.temp, 4600, 'A 燈', '色溫', true], [id.off, 1, 'B 燈', '開關', true]]);
    assert.equal(stored.invalidCount, 0);
    const taken = await ok(await saveGroup('/api/control-groups/' + ids(), 0, '會議', []), 409);
    assert.equal(taken.code, 'nameTaken');
    assert.ok((await read('/api/control-groups')).some(item => item.id === group));
    console.log('PASS: control-groups / members keep their own values; duplicate group name is refused');

    // 清單與權限
    const listed = async (key, cookie) => (await read('/api/virtual-buttons', cookie)).find(item => item.id === button[key]);
    assert.deepEqual((await listed('meeting')).placement, { scope: 'page', pageId: pageA.pageId });
    assert.equal((await listed('all', viewer)).canPress, false);
    assert.equal((await listed('all', operator)).canPress, true);
    await status(401, await send('GET', '/api/virtual-buttons', undefined, ''));
    const press = (key, body = {}, cookie) => send('POST', buttonPath(key) + '/presses', body, cookie);
    await status(401, await press('all', {}, ''));
    await status(403, await press('all', {}, viewer));
    console.log('PASS: virtual-buttons / only accounts with control of the subsystem may press');

    const commands = async name => (await client.query(
      `SELECT "PointId" AS point, "Value" AS value, "Source" AS source, "Actor" AS actor, "Outcome" AS outcome
       FROM scada_equipment_control_audit
       WHERE "SourceName" = $1 AND "TargetKind" = 'control' ORDER BY "AcceptedAt"`, [name])).rows;
    const none = await ok(await press('lonely', {}, operator), 201);
    assert.deepEqual([none.outcome, none.rules, none.results], ['noRules', [], []]);
    assert.deepEqual(await commands('虛擬按鍵「沒人用」（vbutton-operator）'), []);
    console.log('PASS: virtual-buttons / a button without rules says so and sends nothing');

    // 連動：按鍵為輸入，動作套用群組
    const node = (name, config) => ({ id: name, config, x: 0, y: 0 });
    const pressedRule = (name, key, target, onTrue = 1, onFalse = null, kind = 'button') => {
      const rule = ids();
      const definition = {
        name,
        nodes: [
          node('b', { kind: 'point', pointId: 'vbtn:' + button[key] }),
          node('on', { kind: 'compare', op: 'eq', value: 1 }),
          node('act', { kind: 'action', pointId: target, arming: false, onTrue, onFalse }),
        ],
        edges: [{ from: 'b', to: 'on' }, { from: 'on', to: 'act' }],
      };
      return { id: rule, path: '/api/control/interlocks/' + rule, definition, kind };
    };
    const activate = async rule => {
      await ok(await send('PUT', rule.path + '/draft', { revision: 0, definition: rule.definition }));
      await ok(await send('POST', rule.path + '/revisions?revision=1'), 201);
      await ok(await send('PATCH', rule.path + '?revision=2', { enabled: true }));
      cleanup.push(() => send('DELETE', rule.path + '?revision=3'));
    };
    // 一鍵建立：只有條件、沒有動作的草稿可保存
    const bare = ids();
    await ok(await send('PUT', `/api/control/interlocks/${bare}/draft`, { revision: 0, definition: {
      name: '按下「全棟全開」時',
      nodes: [node('b', { kind: 'point', pointId: 'vbtn:' + button.all })], edges: [],
    } }));
    await status(204, await send('DELETE', `/api/control/interlocks/${bare}?revision=1`));

    const applying = pressedRule('BDD 全開', 'all', 'group:' + group);
    await activate(applying);
    const label = '虛擬按鍵「全棟全開」（vbutton-operator）／群組「會議」';
    const pressed = await ok(await press('all', {}, operator), 201);
    assert.deepEqual([pressed.outcome, pressed.rules], ['executed', ['BDD 全開']]);
    const byPoint = Object.fromEntries(pressed.results.map(item => [item.pointId, item]));
    assert.deepEqual([byPoint[id.sw].ok, byPoint[id.dim].ok, byPoint[id.temp].ok, byPoint[id.off].ok], [true, true, true, false],
      JSON.stringify(pressed.results));
    assert.deepEqual([byPoint[id.off].device, byPoint[id.off].reason], ['B 燈', '寫入失敗']);
    assert.equal(slave.coils.get(0), true);
    assert.equal(slave.registers.get(0), 128, '50% 換算為 0–255 的 128');
    assert.equal(slave.registers.get(1), 50, '4600K 換算為 0–100 的 50');
    const audit = await commands(label);
    assert.equal(audit.length, 4, JSON.stringify(audit));
    assert.ok(audit.every(row => row.source === 'Interlock' && row.actor === applying.id));
    const log = await read('/api/operation-log?limit=50');
    assert.ok(log.items.some(item => item.target === '虛擬按鍵－全棟全開' && item.actor === 'vbutton-operator'),
      JSON.stringify(log.items.slice(0, 5)));
    const wording = target => log.items.find(item => item.target === target)?.valueText;
    assert.deepEqual([wording('A 燈－調光'), wording('A 燈－色溫')], ['50%', '4600K'], '紀錄以畫面上的說法顯示');
    console.log('PASS: virtual-buttons / press applies the group, reports per device, records button and person');

    // 連動全部暫停
    await ok(await send('PATCH', '/api/control/interlock-switch', { paused: true }));
    const paused = await ok(await press('all', {}, operator), 201);
    assert.deepEqual([paused.outcome, paused.results], ['paused', []]);
    const still = await ok(await press('toggle', {}, operator), 201);
    assert.deepEqual([still.outcome, (await listed('toggle')).state], ['paused', 0]);
    await ok(await send('PATCH', '/api/control/interlock-switch', { paused: false }));
    assert.equal((await commands(label)).length, audit.length);
    console.log('PASS: virtual-buttons / nothing runs while all automation is paused');

    // 開關型：依切換方向送出成立或解除動作
    const toggling = pressedRule('BDD 走道', 'toggle', id.sw, 1, 0, 'switch');
    await activate(toggling);
    await sleep(1100);
    const off = await ok(await press('toggle', { value: 1 }, operator), 201);
    assert.deepEqual([off.value, off.results.map(item => item.ok)], [1, [true]]);
    assert.equal((await listed('toggle')).state, 1);
    const back = await ok(await press('toggle', {}, operator), 201);
    assert.deepEqual([back.value, back.results.map(item => item.ok)], [0, [true]]);
    assert.deepEqual((await commands('虛擬按鍵「走道」（vbutton-operator）')).map(row => row.value), [1, 0]);
    assert.equal(slave.coils.get(0), false);
    await sleep(1100);
    assert.equal((await commands('BDD 走道')).length, 0, '背景判斷不重複送出');
    console.log('PASS: virtual-buttons / switch buttons trigger on and release actions once');

    // 連鎖深度限制
    await activate(pressedRule('BDD 甲呼叫乙', 'loopC', 'vbtn:' + button.loopD));
    await activate(pressedRule('BDD 乙呼叫甲', 'loopD', 'vbtn:' + button.loopC));
    const chained = await ok(await press('loopC', {}, operator), 201);
    assert.ok(chained.results.some(item => !item.ok && item.reason === '按鍵不存在或連鎖太深'), JSON.stringify(chained));
    console.log('PASS: virtual-buttons / chained presses stop at the depth limit');

    // 排程：按下按鍵、套用群組；紀錄來源為排程
    slave.coils.set(0, false);
    slave.registers.set(0, 0);
    const dueAt = nextMinute(10000);
    const due = siteTime(dueAt);
    const schedule = ids();
    const schedulePath = '/api/control/schedules/' + schedule;
    const definition = {
      name: 'BDD 按鍵排程', mode: 'once', date: due.date, holidays: [],
      targets: [{ kind: 'button', pointId: button.all }, { kind: 'group', pointId: group }],
      entries: [entry(due.time, { target: 0, op: 'set', value: 1 }, { target: 1, op: 'set', value: 1 })],
    };
    await status(403, await send('PUT', schedulePath + '/draft', { revision: 0, definition }, operator));
    // 色溫超出設定範圍：排程不可儲存；連動可存草稿、不可發布，並說明可用範圍
    const tooWarm = await ok(await send('PUT', schedulePath + '/draft', { revision: 0, definition: { ...definition,
      targets: [{ kind: 'control', pointId: id.temp }], entries: [entry(due.time, { target: 0, op: 'set', value: 150 })] } }), 400);
    assert.deepEqual(tooWarm.errors, { '': [due.time + ' 的色溫 150 超出可用範圍 0–100'] });
    const warmRule = pressedRule('BDD 色溫超出', 'all', id.temp, 150);
    await ok(await send('PUT', warmRule.path + '/draft', { revision: 0, definition: warmRule.definition }));
    cleanup.push(() => send('DELETE', warmRule.path + '?revision=1'));
    const refusedRule = await ok(await send('POST', warmRule.path + '/revisions?revision=1'), 400);
    assert.deepEqual(refusedRule.errors, { 'nodes.act': ['色溫 150 超出可用範圍 0–100'] });
    console.log('PASS: virtual-buttons / color temperatures outside the range are refused on save');
    await status(200, await send('PUT', schedulePath + '/draft', { revision: 0, definition }));
    await status(201, await send('POST', schedulePath + '/revisions?revision=1'));
    await status(200, await send('PATCH', schedulePath + '?revision=2', { enabled: true }));
    cleanup.push(() => send('DELETE', schedulePath + '?revision=3'));
    const listedSchedule = (await read('/api/control/schedules')).find(item => item.id === schedule);
    assert.deepEqual(listedSchedule.targets.map(item => item.name).sort(), ['群組－會議', '虛擬按鍵－全棟全開']);

    // 使用中的按鍵與群組不可刪除，並列出使用者
    for (const [path, revision] of [[buttonPath('all'), 1], [groupPath, 1]]) {
      const refused = await ok(await send('DELETE', `${path}?revision=${revision}`), 409);
      assert.equal(refused.code, 'inUse');
      const users = refused.users.map(item => [item.kind, item.name]);
      assert.ok(users.some(([kind, name]) => kind === 'interlock' && name === 'BDD 全開'), JSON.stringify(users));
      assert.ok(users.some(([kind, name]) => kind === 'schedule' && name === 'BDD 按鍵排程'), JSON.stringify(users));
    }
    console.log('PASS: virtual-buttons / buttons and groups in use cannot be deleted');

    await until(async () => (await commands('BDD 按鍵排程／虛擬按鍵「全棟全開」／群組「會議」')).length === 4
      && (await commands('BDD 按鍵排程／群組「會議」')).length === 4, '排程沒有按下按鍵與套用群組', 1500);
    const scheduled = await commands('BDD 按鍵排程／群組「會議」');
    assert.ok(scheduled.every(row => row.source === 'Schedule'));
    const { rows: runs } = await client.query(
      'SELECT "Kind" AS kind, "Outcome" AS outcome FROM scada_equipment_schedule_runs WHERE "ScheduleId" = $1 ORDER BY "Kind"',
      [schedule]);
    assert.deepEqual(runs, [{ kind: 'button', outcome: 'submitted' }, { kind: 'group', outcome: 'submitted' }]);
    console.log('PASS: virtual-buttons / schedules press buttons and apply groups, recorded as schedule');

    // 點位刪除：成員失效但保留名稱，其他成員照常寫入
    await status(200, await offPoints(1));
    const reduced = await read(groupPath);
    assert.equal(reduced.invalidCount, 1);
    assert.deepEqual([reduced.members[3].pointId, reduced.members[3].equipmentName, reduced.members[3].pointName,
      reduced.members[3].valid], [null, 'B 燈', '開關', false]);
    const partial = await ok(await press('all', {}, operator), 201);
    assert.deepEqual(partial.results.filter(item => item.ok).map(item => item.pointId).sort(), [id.sw, id.dim, id.temp].sort());
    assert.ok(partial.results.some(item => !item.ok && item.device === 'B 燈' && item.reason.includes('失效')),
      JSON.stringify(partial.results));
    // 儲存時帶回失效成員的位置即保留
    const kept = await ok(await saveGroup(groupPath, 1, '會議',
      [...members.slice(0, 3), { pointId: null, value: 1, position: reduced.members[3].position }]));
    assert.equal(kept.invalidCount, 1);
    console.log('PASS: control-groups / deleted points become invalid members; the rest still apply');

    // 刪除群組或按鍵不影響設備與點位
    for (const undo of cleanup.splice(0).reverse()) await status(204, await undo());
    await status(204, await send('DELETE', groupPath + '?revision=2'));
    await status(204, await send('DELETE', buttonPath('all') + '?revision=1'));
    const { rows: [remaining] } = await client.query(
      'SELECT count(*)::int AS total FROM scada_points WHERE id = ANY($1::uuid[])', [[id.sw, id.dim]]);
    assert.equal(remaining.total, 2);
    for (const equipment of [lamp, offline])
      await status(204, await send('DELETE', '/api/equipment/' + equipment));
    // 頁面取消使用時專屬按鍵一併刪除
    await client.query('DELETE FROM site_subsystem_pages WHERE page_id = $1', [pageA.pageId]);
    assert.equal(await listed('meeting'), undefined);
    assert.ok(await listed('toggle'));
    console.log('PASS: virtual-buttons / deleting keeps equipment; page buttons go with their page');
  } finally {
    for (const undo of [...fixtures, ...cleanup].reverse()) await undo();
    await client.query("DELETE FROM scada_accounts WHERE username LIKE 'vbutton-%'");
    await client.query("DELETE FROM scada_roles WHERE id LIKE 'vbutton-%'");
    await pageB.remove().catch(() => {});
    await pageA.remove().catch(() => {});
    await slave.close();
    slave.server.unref();
  }
}

export const scenario = {
  name: 'virtual-buttons',
  order: 378,
  run: ({ client, url, administrator }) => verifyVirtualButtons(client, url, administrator),
};
