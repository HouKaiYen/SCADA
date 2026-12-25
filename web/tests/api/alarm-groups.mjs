import assert from 'node:assert/strict';
import { once } from 'node:events';
import { startSlave } from './equipment-control-points.mjs';
import { releaseEndpoint } from './modbus-slave.mjs';
import { openSocket } from './page-subscriptions.mjs';
import { createSubsystemGraphic, roleBody } from './role-fixtures.mjs';

const path = '/api/alarm-groups';

// OpenSpec save-alarm-groups：群組保存在伺服器、取代成員的單點警報、成員刪除與停用。
export async function verifyAlarmGroups(client, url, administrator) {
  // 兩台從站：第二台可單獨中斷，驗證「一個恢復、另一個通訊中斷」
  const slaves = [startSlave(), startSlave()];
  const sockets = new Set();
  slaves[1].server.on('connection', (socket) => sockets.add(socket));
  await Promise.all(slaves.map((slave) => once(slave.server, 'listening')));
  const secondPort = slaves[1].server.address().port;
  const [main, remote] = slaves;

  const send = (method, target, body, cookie = administrator) => fetch(url + target, {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const ok = async (response, status = 200) => {
    assert.equal(response.status, status, await response.clone().text());
    return response;
  };
  const login = async (username, password, role) => {
    await ok(await send('POST', '/api/accounts', { username, password, role }), 201);
    const response = await ok(await fetch(url + '/api/sessions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }),
    }), 204);
    return response.headers.get('set-cookie').split(';')[0];
  };

  try {
    // 自備子系統與頁面，不依賴其他情境
    const graphic = await createSubsystemGraphic(client, 'hvac');
    const page = graphic.pageId;

    const addresses = {};
    for (const [index, slave] of slaves.entries()) {
      await releaseEndpoint(client, slave.server.address().port);
      const { rows: [link] } = await client.query(`
        INSERT INTO scada_modbus_connections (id, transport, host, port, timeout_ms, retries)
        VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', $1, 500, 0) RETURNING id`, [slave.server.address().port]);
      const { rows: [device] } = await client.query(`
        WITH device AS (
          INSERT INTO scada_devices (category_code, name, protocol) VALUES ('hvac', $2, 'modbus') RETURNING id
        ), settings AS (
          INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id)
          SELECT id, $1, 'tcp', 1 FROM device
        ) SELECT id FROM device`, [link.id, 'IO-GRP-' + index]);
      const wanted = index === 0
        ? [['a', 'coil', 0], ['b', 'coil', 1], ['temp', 'holdingRegister', 0], ['mode', 'holdingRegister', 1]]
        : [['c', 'coil', 0]];
      for (const [key, area, number] of wanted) {
        const { rows: [point] } = await client.query(`
          WITH point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
          INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, $3, $4 FROM point RETURNING point_id`,
        [device.id, 'GRP ' + key, area, number]);
        addresses[key] = point.point_id;
      }
    }

    const equipment = crypto.randomUUID();
    await ok(await send('POST', '/api/equipment',
      { id: equipment, name: '群組測試偵煙', subsystemId: 'hvac', pageId: page }), 201);
    const id = Object.fromEntries(['a', 'b', 'c', 'temp', 'mode'].map((key) => [key, crypto.randomUUID()]));
    const smoke = (key, name) => ({ id: id[key], name, addressId: addresses[key], decode: { mode: 'direct' },
      alarm: { enabled: true, condition: 'on', text: name + '動作', level: 1 } });
    const points = [
      smoke('a', '偵煙A'), smoke('b', '偵煙B'), smoke('c', '偵煙C'),
      { id: id.temp, name: '送風溫度', addressId: addresses.temp, decode: { mode: 'registers', format: 'uint16' },
        alarm: { enabled: true, condition: 'above', threshold: 30, text: '送風溫度偏高', level: 3 } },
      { id: id.mode, name: '盤面狀態', addressId: addresses.mode, decode: { mode: 'codeMap' },
        alarm: { enabled: true, condition: 'code', text: '盤面', level: 3 },
        states: [{ code: 0, text: '正常', level: null }, { code: 1, text: '故障', level: 3 },
          { code: 2, text: '警戒', level: 5 }] },
    ];
    let revision = 0;
    const publish = async (next) => {
      await ok(await send('PUT', `/api/equipment/${equipment}/points`,
        { revision, runPointId: null, cardRows: [], points: next }));
      revision++;
    };
    await publish(points);

    const read = async (cookie = administrator) => (await ok(await send('GET', path, undefined, cookie))).json();
    const save = (body, cookie) => send('PUT', path, body, cookie);
    const group = (name, keys, more = {}) => ({ id: crypto.randomUUID(), name, level: '重大', pageId: page,
      category: '火警', icon: null, members: keys.map((key) => ({ pointId: id[key], code: null })), ...more });

    // ---- 保存警報群組（其他情境可能先存過群組，版次從目前的值算起）
    const { revision: initial } = await read();
    assert.deepEqual(await read(), { revision: initial, groups: [] });
    assert.equal((await fetch(url + path)).status, 401);
    const operator = await login('group-operator', 'GroupOperator2026!', 'operator');
    const fire = group('4F 火警', ['a', 'b', 'c']);
    assert.equal((await save({ revision: initial, groups: [fire] }, operator)).status, 403);
    assert.deepEqual(await read(), { revision: initial, groups: [] });
    console.log('PASS: alarm-groups / saving needs engineering permission');

    const saved = await (await ok(await save({ revision: initial, groups: [fire] }))).json();
    assert.equal(saved.revision, initial + 1);
    const sorted = (value) => ({ ...value,
      members: [...value.members].sort((x, y) => x.pointId.localeCompare(y.pointId) || (x.code ?? 0) - (y.code ?? 0)) });
    const engineer = await login('group-engineer', 'GroupEngineer2026!', 'engineer');
    assert.deepEqual((await read(engineer)).groups.map(sorted), [sorted(fire)]);
    console.log('PASS: alarm-groups / another computer reads the same groups');

    const stale = await save({ revision: initial, groups: [] }, engineer);
    assert.equal(stale.status, 409, await stale.clone().text());
    assert.equal((await read()).groups.length, 1);
    console.log('PASS: alarm-groups / a stale save is rejected and keeps the other change');

    const rejected = async (groups, ...expected) => {
      const response = await save({ revision: initial + 1, groups });
      const text = await response.text();
      assert.equal(response.status, 400, text);
      for (const part of expected) assert.ok(text.includes(part), `${part} 不在 ${text}`);
    };
    await rejected([fire, group('重複群組', ['a'])], '重複群組', '偵煙A');
    const missing = crypto.randomUUID();
    await rejected([fire, group('找不到點位', [], { members: [{ pointId: missing, code: null }] })],
      '找不到點位', missing);
    await rejected([fire, group('沒有這個頁面', [], { pageId: crypto.randomUUID() })], '沒有這個頁面');
    await rejected([fire, group('', [])]);
    assert.equal((await read()).revision, initial + 1);
    console.log('PASS: alarm-groups / duplicate or unknown members are rejected with their names');

    const { rows: [audit] } = await client.query(`
      SELECT "Summary" AS summary FROM scada_audit_events
      WHERE "Operation" = 'alarm.groups.save' AND "StatusCode" < 300 ORDER BY "OccurredAt" DESC LIMIT 1`);
    assert.ok(audit?.summary?.includes('4F 火警'), JSON.stringify(audit));
    console.log('PASS: alarm-groups / the change is recorded with the group name');

    // ---- 群組取代成員警報
    const active = async () => (await ok(await send('GET', '/api/alarms?state=active'))).json();
    // 其他情境可能留下進行中的警報，只看本情境之後發生的規則
    const others = new Set((await active()).map((item) => item.ruleId));
    const unrecovered = async () => (await active()).filter((item) => item.recoveredAt === null && !others.has(item.ruleId));
    const until = async (message, check, seconds = 20) => {
      for (let attempt = 0; attempt < seconds * 10; attempt++) {
        const result = await check();
        if (result) return result;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.fail(message + '：' + JSON.stringify((await unrecovered())
        .map((item) => [item.name, item.triggeredPointIds, item.incomplete])));
    };
    const raisedBy = (ruleId, keys) => until(`群組警報應包含 ${keys}`, async () => {
      const rows = (await unrecovered()).filter((item) => item.ruleId === ruleId);
      return rows.length === 1 && keys.every((key) => rows[0].triggeredPointIds.includes(id[key])) && rows[0];
    });
    const singleOf = (key) => until(`應有 ${key} 的單點警報`, async () => (await unrecovered())
      .find((item) => item.pointId === id[key] && !groupIds.has(item.ruleId)));
    const quiet = () => until('警報應全部復歸', async () => (await unrecovered()).length === 0);
    const settle = () => new Promise((resolve) => setTimeout(resolve, 3000));
    const groupIds = new Set([fire.id]);
    const names = async () => (await unrecovered()).map((item) => item.name);

    main.coils.set(0, true);
    const first = await raisedBy(fire.id, ['a']);
    remote.coils.set(0, true);
    const both = await raisedBy(fire.id, ['a', 'c']);
    assert.equal(both.id, first.id);
    assert.deepEqual([both.level, both.name, both.subsystemId], ['重大', '4F 火警', 'hvac']);
    assert.deepEqual(await names(), ['4F 火警']);
    console.log('PASS: alarm-groups / two members raise one group alarm and no point alarm');

    main.coils.set(0, false);
    remote.server.close();
    for (const socket of sockets) socket.destroy();
    await until('斷線成員應使群組警報維持且註記不完整', async () => (await unrecovered())
      .some((item) => item.id === first.id && item.incomplete));
    remote.coils.set(0, false);
    remote.server.listen(secondPort, '127.0.0.1');
    await once(remote.server, 'listening');
    await quiet();
    console.log('PASS: alarm-groups / the group recovers only after every member is confirmed normal');

    // 離開群組
    const current = async () => (await read());
    const replace = async (groups) => {
      const response = await ok(await save({ revision: (await current()).revision, groups }));
      for (const item of groups) groupIds.add(item.id);
      return response.json();
    };
    const without = { ...fire, members: fire.members.filter((member) => member.pointId !== id.c) };
    await replace([without]);
    remote.coils.set(0, true);
    const own = await singleOf('c');
    assert.equal(own.name, '偵煙C動作');
    assert.deepEqual(await names(), ['偵煙C動作']);
    console.log('PASS: alarm-groups / a member that left raises its own alarm again');

    // 進行中的單點警報加入群組：原事件復歸，改由群組重新產生
    await replace([fire]);
    await raisedBy(fire.id, ['c']);
    assert.deepEqual(await names(), ['4F 火警']);
    console.log('PASS: alarm-groups / joining a group moves an active point alarm to the group');

    // 解散群組：群組事件復歸，成員恢復單點警報
    await replace([]);
    await singleOf('c');
    assert.deepEqual(await names(), ['偵煙C動作']);
    remote.coils.set(0, false);
    await quiet();
    console.log('PASS: alarm-groups / dissolving a group restores the point alarms');

    // 修改成員點位的警報設定；送風溫度偏高在群組中
    const air = group('空調異常', ['temp'], { level: '一般', category: '故障' });
    main.registers.set(0, 29);
    await replace([air]);
    await settle();
    assert.deepEqual(await names(), []);
    const lowered = points.map((point) => point.id === id.temp
      ? { ...point, alarm: { ...point.alarm, threshold: 28 } } : point);
    await publish(lowered);
    const hot = await raisedBy(air.id, ['temp']);
    assert.deepEqual([hot.level, await names()], ['一般', ['空調異常']]);
    main.registers.set(0, 0);
    await quiet();
    console.log('PASS: alarm-groups / a member threshold change applies to the group alarm');

    // 同一點位的兩個代碼放進同一個群組
    const board = group('盤面異常', [], { level: '一般', category: '故障',
      members: [{ pointId: id.mode, code: 1 }, { pointId: id.mode, code: 2 }] });
    await replace([air, board]);
    main.registers.set(1, 2);
    const warned = await raisedBy(board.id, ['mode']);
    assert.equal(warned.stateText, '警戒');
    assert.deepEqual(await names(), ['盤面異常']);
    main.registers.set(1, 0);
    await quiet();
    console.log('PASS: alarm-groups / two codes of one point can share a group');

    // ---- 群組成員刪除或停用警報
    const rooms = group('4F 火警', ['a', 'b']);
    await replace([rooms]);
    const disarmed = lowered.map((point) => point.id === id.b
      ? { ...point, alarm: { ...point.alarm, enabled: false } } : point);
    await publish(disarmed);
    main.coils.set(1, true);
    await settle();
    assert.deepEqual(await names(), []);
    assert.equal((await current()).groups[0].members.length, 2);
    main.coils.set(1, false);
    await publish(lowered);
    console.log('PASS: alarm-groups / a member with its alarm switched off stays but does not raise');

    main.coils.set(0, true);
    const burning = await raisedBy(rooms.id, ['a']);
    const before = await current();
    const withoutA = lowered.filter((point) => point.id !== id.a);
    await publish(withoutA);
    await quiet();
    let view = await current();
    assert.deepEqual(view.groups[0].members, [{ pointId: id.b, code: null }]);
    assert.ok(view.revision > before.revision, '刪除成員點位後，舊畫面的儲存要被拒絕');
    const history = (await (await ok(await send('GET', '/api/alarms?state=all'))).json())
      .find((item) => item.id === burning.id);
    assert.deepEqual(history.triggeredPointIds, [id.a]);
    main.coils.set(0, false);
    console.log('PASS: alarm-groups / deleting a member recovers the alarm and keeps its history');

    main.coils.set(1, true);
    await raisedBy(rooms.id, ['b']);
    await publish(withoutA.filter((point) => point.id !== id.b));
    await quiet();
    view = await current();
    assert.deepEqual([view.groups[0].name, view.groups[0].members], ['4F 火警', []]);
    console.log('PASS: alarm-groups / a group without members is kept and raises nothing');

    // 可查看範圍：只看得到可查看子系統的成員
    await ok(await send('PUT', '/api/roles/group-fire-only', roleBody('group-fire-only',
      { subsystems: [{ id: 'fire', actions: ['view'] }] })));
    const outsider = await login('group-outsider', 'GroupOutsider2026!', 'group-fire-only');
    await replace([group('空調異常', ['temp'])]);
    assert.deepEqual((await read(outsider)).groups, []);
    assert.equal((await read(operator)).groups.length, 1);
    console.log('PASS: alarm-groups / members outside the visible subsystems are not listed');

    // 成員跨子系統：看得到任一成員的子系統，就看得到這則群組警報與推送；訪客只看事件所屬的公開子系統
    const { rows: [energy] } = await client.query("SELECT enabled FROM site_subsystems WHERE id = 'energy'");
    await client.query(`INSERT INTO site_subsystems (id, enabled, sort_order) VALUES ('energy', true, 0)
      ON CONFLICT (id) DO UPDATE SET enabled = true`);
    const meter = crypto.randomUUID();
    const meterPoint = crypto.randomUUID();
    await ok(await send('POST', '/api/equipment', { id: meter, name: '群組測試電表', subsystemId: 'energy' }), 201);
    await ok(await send('PUT', `/api/equipment/${meter}/points`, { revision: 0, runPointId: null, cardRows: [], points: [
      { ...points.find((point) => point.id === id.a), id: meterPoint, name: '電表故障' }] }));
    await ok(await send('PUT', '/api/roles/group-energy-only', roleBody('group-energy-only',
      { subsystems: [{ id: 'energy', actions: ['view'] }] })));
    const energyViewer = await login('group-energy', 'GroupEnergy2026!', 'group-energy-only');
    const mixed = group('跨子系統異常', ['temp']);
    mixed.members.push({ pointId: meterPoint, code: null });
    await replace([mixed]);
    const seen = async (cookie) => (await (await ok(await send('GET', '/api/alarms?state=active', undefined, cookie))).json())
      .filter((item) => item.ruleId === mixed.id).length;
    const watching = [await openSocket(url, energyViewer), await openSocket(url, outsider)];
    main.registers.set(0, 99);
    await raisedBy(mixed.id, ['temp']);
    assert.deepEqual([await seen(energyViewer), await seen(operator), await seen(outsider)], [1, 1, 0]);
    const pushed = (socket) => socket.messages.filter((frame) => frame.target === 'AlarmEvent'
      && frame.arguments[0].text === '跨子系統異常').length;
    await until('看得到其中一個成員的人應收到推送', async () => pushed(watching[0]) > 0);
    assert.equal(pushed(watching[1]), 0);
    await Promise.all(watching.map((socket) => socket.close()));
    main.registers.set(0, 0);
    await quiet();
    console.log('PASS: alarm-groups / a group across subsystems is seen by viewers of any member subsystem');
    await ok(await send('DELETE', '/api/equipment/' + meter), 204);
    await client.query('UPDATE site_subsystems SET enabled = $1 WHERE id = $2', [energy?.enabled ?? false, 'energy']);

    await replace([]);
    await ok(await send('DELETE', '/api/equipment/' + equipment), 204);
    await graphic.remove();
  } finally {
    for (const socket of sockets) socket.destroy();
    await Promise.all(slaves.map((slave) => new Promise((resolve) => slave.server.close(resolve))));
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'alarm-groups',
  seconds: 35,
  order: 385,
  run: async ({ url, administrator, client }) => {
    await verifyAlarmGroups(client, url, administrator);
  },
};
