import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { demoPoint, roleBody } from './role-fixtures.mjs';

const separator = '\x1e';

export async function openSocket(url, cookie) {
  const headers = { Cookie: cookie };
  const hub = url + '/hubs/realtime';
  const response = await fetch(hub + '/negotiate?negotiateVersion=1', { method: 'POST', headers });
  assert.equal(response.status, 200);
  const { connectionToken } = await response.json();
  const socket = new WebSocket(hub.replace(/^http/, 'ws') + '?id=' + encodeURIComponent(connectionToken), { headers });
  const messages = [];
  socket.addEventListener('message', ({ data }) => {
    messages.push(...data.split(separator).filter(Boolean).map(JSON.parse));
  });
  try {
    await new Promise((resolve, reject) => {
      const signal = AbortSignal.timeout(5000);
      socket.addEventListener('open', resolve, { once: true, signal });
      socket.addEventListener('error', reject, { once: true, signal });
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    const send = frame => socket.send(JSON.stringify(frame) + separator);
    const wait = async (predicate) => {
      for (let attempt = 0; attempt < 100; attempt++) {
        const index = messages.findIndex(predicate);
        if (index >= 0) return messages.splice(index, 1)[0];
        await delay(100);
      }
      assert.fail('Missing SignalR frame. Received ' + JSON.stringify(messages));
    };
    send({ protocol: 'json', version: 1 });
    await wait(frame => !frame.type && !frame.error);
    let invocation = 0;
    return {
      messages, wait,
      closed: new Promise(resolve => socket.addEventListener('close', resolve, { once: true })),
      close: () => socket.close(),
      async call(target, ...args) {
        const invocationId = String(++invocation);
        send({ type: 1, invocationId, target, arguments: args });
        return wait(frame => frame.type === 3 && frame.invocationId === invocationId);
      },
    };
  } catch (error) {
    socket.close();
    throw error;
  }
}

// 子系統頁面的即時訂閱：其他情境沒有涵蓋的登出、撤權、品質變化、取消訂閱與斷線後重新同步。
export async function verifyPageSubscriptions(database, url, administrator) {
  const api = (path, cookie = administrator, method = 'GET', body) => fetch(url + path, {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.equal((await fetch(url + '/hubs/realtime/negotiate', { method: 'POST' })).status, 401);
  const { id: pointId, address } = await demoPoint(database);
  const change = async value => {
    assert.equal((await api('/api/simulator/' + address, administrator, 'PUT', { value })).status, 204);
  };

  const subsystem = 'ventilation';
  const { rows: [previous] } = await database.query('SELECT enabled FROM scada_site_subsystems WHERE id = $1', [subsystem]);
  await database.query(
    `INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0)
     ON CONFLICT (id) DO UPDATE SET enabled = true`, [subsystem]);
  // A 頁放示範點位所屬的設備，B 頁沒有設備
  const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
  for (const page of [a, b]) {
    await database.query('INSERT INTO scada_site_pages (id, name, sort_order) VALUES ($1, $2, 0)', [page, 'live-' + page.slice(0, 8)]);
    await database.query('INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', [subsystem, page]);
  }
  const equipment = crypto.randomUUID();
  assert.equal((await api('/api/equipment', administrator, 'POST',
    { id: equipment, name: 'EF-live', subsystemId: subsystem, pageId: a })).status, 201);
  await database.query(
    `INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
     VALUES ($1, $2, 0, '', '', '')`, [pointId, equipment]);
  const screenA = `page:${subsystem}:${a}`;
  const screenB = `page:${subsystem}:${b}`;
  const readSnapshot = async (cookie = administrator) => api(`/api/screens/${screenA}/snapshot`, cookie);
  const snapshot = async () => (await (await readSnapshot()).json()).samples[0];

  const saveRole = async subsystems => {
    assert.equal((await api('/api/roles/graphic-test', administrator, 'PUT', roleBody('Graphics test', { subsystems }))).status, 200);
  };
  const grant = { id: subsystem, actions: ['view'] };
  await saveRole([grant]);
  const login = await api('/api/sessions', '', 'POST', { username: 'graphics-user', password: 'GraphicViewer2026!' });
  assert.equal(login.status, 204);
  const viewer = login.headers.get('set-cookie').split(';')[0];
  const sockets = [];
  const connect = async cookie => {
    const client = await openSocket(url, cookie);
    sockets.push(client);
    return client;
  };
  const update = 'ScreenPointSamplesChanged';
  const pending = (client, target) => client.messages.some(frame => frame.target === target);
  const expect = async (client, value, quality = 'good') => {
    const frame = await client.wait(item => item.target === update && item.arguments[0].changes.some(change => change.value === value));
    const { screen, changes } = frame.arguments[0];
    assert.equal(screen, screenA);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].pointId, pointId);
    assert.equal(changes[0].quality, quality);
    return changes[0];
  };
  try {
    const unsubscribed = await connect(administrator);
    const first = await connect(administrator);
    const second = await connect(administrator);
    const restricted = await connect(viewer);
    assert.ok((await restricted.call('SubscribeScreen', 'page:hvac:' + a)).error);
    assert.ok((await restricted.call('SubscribePage', 'demo-fan')).error, '舊訂閱方法已移除');
    assert.equal((await restricted.call('SubscribeScreen', screenA)).error, undefined);
    assert.equal((await first.call('SubscribeScreen', screenA)).error, undefined);
    assert.equal((await second.call('SubscribeScreen', screenB)).error, undefined);
    const before = await snapshot();
    await change(81);
    const changed = await expect(first, 81);
    await expect(restricted, 81);
    const newer = (current, incoming) => !current.version || incoming.version > current.version ? incoming : current;
    assert.equal(newer(before, changed).value, 81);
    assert.equal(newer(changed, before).value, 81);
    assert.equal((await snapshot()).version, changed.version);
    await delay(250);
    assert.equal(pending(unsubscribed, 'PointSamplesChanged'), false);
    assert.equal(pending(unsubscribed, update), false);
    assert.equal(pending(second, update), false);
    assert.equal(pending(first, 'PointSamplesChanged'), false);
    assert.equal(pending(second, 'PointSamplesChanged'), false);
    const alarms = await (await api('/api/alarms?state=active')).json();
    const alarm = alarms.find(item => !item.acknowledgedAt);
    assert.ok(alarm);
    assert.equal((await api('/api/alarms/' + alarm.id + '/acknowledgement', administrator, 'PUT')).status, 204);
    for (const client of [unsubscribed, first]) {
      assert.deepEqual((await client.wait(frame => frame.target === 'AlarmsChanged')).arguments, []);
    }

    await saveRole([]);
    await change(null);
    await expect(first, null, 'communicationLost');
    assert.ok((await restricted.call('SubscribeScreen', screenA)).error);
    assert.equal(pending(restricted, update), false);
    await saveRole([grant]);
    assert.equal((await restricted.call('SubscribeScreen', screenA)).error, undefined);
    assert.equal((await api('/api/sessions/current', viewer, 'DELETE')).status, 204);
    assert.equal((await readSnapshot(viewer)).status, 401);
    await change(82);
    await expect(first, 82);
    // 登出後伺服器直接中斷該連線，之後不再收到任何資料
    assert.ok(await Promise.race([restricted.closed.then(() => true), delay(5000, false, { ref: false })]), '登出後中斷連線');
    assert.equal(pending(restricted, update), false);

    assert.equal((await first.call('UnsubscribeScreen')).error, undefined);
    assert.equal((await second.call('SubscribeScreen', screenA)).error, undefined);
    await change(83);
    await expect(second, 83);
    assert.equal(pending(first, update), false);
    second.close();
    await change(84);
    const fresh = await connect(administrator);
    assert.equal((await fresh.call('SubscribeScreen', screenA)).error, undefined);
    for (let attempt = 0; attempt < 100 && (await snapshot()).value !== 84; attempt++) await delay(100);
    const restored = await snapshot();
    assert.equal(restored.value, 84);
    assert.ok(restored.version > changed.version);
    assert.equal(newer(restored, changed).value, 84);
    console.log('PASS: realtime / subsystem page subscription isolation, logout, revocation and resynchronization');
    return { pointId };
  } finally {
    for (const client of sockets) client.close();
    await saveRole([grant]);
    await database.query('DELETE FROM scada_equipment_points WHERE equipment_id = $1', [equipment]);
    await database.query('DELETE FROM scada_equipment WHERE id = $1', [equipment]);
    await database.query('DELETE FROM scada_site_subsystem_pages WHERE page_id = ANY($1)', [[a, b]]);
    await database.query('DELETE FROM scada_site_pages WHERE id = ANY($1)', [[a, b]]);
    if (!previous) await database.query('DELETE FROM scada_site_subsystems WHERE id = $1', [subsystem]);
    else await database.query('UPDATE scada_site_subsystems SET enabled = $2 WHERE id = $1', [subsystem, previous.enabled]);
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'page-subscriptions',
  needs: ['acquisition', 'role-access'],
  order: 310,
  run: async ({ url, administrator, client, shared }) => {
    shared.demoPoint = await verifyPageSubscriptions(client, url, administrator);
  },
};
