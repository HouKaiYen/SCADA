import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { createSubsystemGraphic, roleBody } from './role-fixtures.mjs';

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

export async function verifyPageSubscriptions(database, url, administrator) {
  const api = (path, cookie = administrator, method = 'GET', body) => fetch(url + path, {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.equal((await fetch(url + '/hubs/realtime/negotiate', { method: 'POST' })).status, 401);
  const page = '/api/graphics/demo-fan';
  const snapshot = async () => (await (await api(page + '/samples')).json())[0];
  const layout = await (await api(page)).json();
  const { pointId } = layout.placements[0];
  const { rows: [{ address }] } = await database.query(
    'SELECT address FROM scada_point_bindings WHERE point_id = $1', [pointId]);
  const change = async value => {
    assert.equal((await api('/api/simulator/' + address, administrator, 'PUT', { value })).status, 204);
  };
  // 非工程人員以子系統授權查看：受限使用者訂閱的是屬於送排風子系統的圖控頁
  const scoped = await createSubsystemGraphic(database, 'ventilation');
  const saveRole = async subsystems => {
    assert.equal((await api('/api/roles/graphic-test', administrator, 'PUT', roleBody('Graphics test', { subsystems }))).status, 200);
  };
  const grant = { id: 'ventilation', actions: ['view'] };
  await saveRole([grant]);
  const login = async () => {
    const result = await api('/api/sessions', '', 'POST', {
      username: 'graphics-user', password: 'GraphicViewer2026!',
    });
    assert.equal(result.status, 204);
    return result.headers.get('set-cookie').split(';')[0];
  };
  const viewer = await login();
  const sockets = [];
  const connect = async cookie => {
    const client = await openSocket(url, cookie);
    sockets.push(client);
    return client;
  };
  const update = 'PagePointSamplesChanged';
  const pending = (client, target) => client.messages.some(frame => frame.target === target);
  const expect = async (client, value, quality = 'good') => {
    const frame = await client.wait(item => item.target === update && item.arguments[0].changes.some(change => change.value === value));
    const { page, changes } = frame.arguments[0];
    assert.ok(['demo-fan', scoped.slug].includes(page));
    assert.equal(changes.length, 1);
    assert.equal(changes[0].pointId, pointId);
    assert.equal(changes[0].quality, quality);
    return changes[0];
  };
  try {
    const legacy = await connect(administrator);
    const first = await connect(administrator);
    const second = await connect(administrator);
    const restricted = await connect(viewer);
    assert.ok((await restricted.call('SubscribePage', 'energy-fixture')).error);
    assert.equal((await restricted.call('SubscribePage', scoped.slug)).error, undefined);
    assert.equal((await first.call('SubscribePage', 'demo-fan')).error, undefined);
    assert.equal((await second.call('SubscribePage', 'energy-fixture')).error, undefined);
    const before = await snapshot();
    await change(81);
    const changed = await expect(first, 81);
    await expect(restricted, 81);
    const newer = (current, incoming) => !current.version || incoming.version > current.version ? incoming : current;
    assert.equal(newer(before, changed).value, 81);
    assert.equal(newer(changed, before).value, 81);
    assert.equal((await snapshot()).version, changed.version);
    assert.deepEqual((await legacy.wait(frame => frame.target === 'PointSamplesChanged')).arguments, []);
    assert.equal(pending(second, update), false);
    assert.equal(pending(first, 'PointSamplesChanged'), false);
    assert.equal(pending(second, 'PointSamplesChanged'), false);
    const alarms = await (await api('/api/alarms?state=active')).json();
    const alarm = alarms.find(item => !item.acknowledgedAt);
    assert.ok(alarm);
    assert.equal((await api('/api/alarms/' + alarm.id + '/acknowledgement', administrator, 'PUT')).status, 204);
    for (const client of [legacy, first]) {
      assert.deepEqual((await client.wait(frame => frame.target === 'AlarmsChanged')).arguments, []);
    }

    await saveRole([]);
    await change(null);
    await expect(first, null, 'communicationLost');
    assert.ok((await restricted.call('SubscribePage', scoped.slug)).error);
    assert.equal(pending(restricted, update), false);
    await saveRole([grant]);
    assert.equal((await restricted.call('SubscribePage', scoped.slug)).error, undefined);
    assert.equal((await api('/api/sessions/current', viewer, 'DELETE')).status, 204);
    assert.equal((await api(page, viewer)).status, 401);
    await change(82);
    await expect(first, 82);
    // 登出後伺服器直接中斷該連線，之後不再收到任何資料
    assert.ok(await Promise.race([restricted.closed.then(() => true), delay(5000, false, { ref: false })]), '登出後中斷連線');
    assert.equal(pending(restricted, update), false);

    assert.equal((await first.call('UnsubscribePage')).error, undefined);
    assert.equal((await second.call('SubscribePage', 'demo-fan')).error, undefined);
    await change(83);
    await expect(second, 83);
    assert.equal(pending(first, update), false);
    second.close();
    await change(84);
    const fresh = await connect(administrator);
    assert.equal((await fresh.call('SubscribePage', 'demo-fan')).error, undefined);
    for (let attempt = 0; attempt < 100 && (await snapshot()).value !== 84; attempt++) await delay(100);
    const restored = await snapshot();
    assert.equal(restored.value, 84);
    assert.ok(restored.version > changed.version);
    assert.equal(newer(restored, changed).value, 84);

    assert.equal((await api(page, administrator, 'PUT', {
      title: layout.title, version: layout.version, image: null, placements: [],
    })).status, 200);
    legacy.messages.length = 0;
    await change(85);
    for (let attempt = 0; attempt < 100; attempt++) {
      const latest = await (await api('/api/points/' + pointId + '/latest')).json();
      if (latest.value === 85) break;
      await delay(100);
    }
    assert.equal((await (await api('/api/points/' + pointId + '/latest')).json()).value, 85);
    await legacy.wait(frame => frame.target === 'PointSamplesChanged');
    await delay(250);
    assert.equal(fresh.messages.some(frame => frame.target === update
      && frame.arguments[0].changes.some(sample => sample.value === 85)), false);
    assert.deepEqual(await (await api(page + '/samples')).json(), []);
    console.log('PASS: realtime / WebSocket page isolation, logout, revocation, layout removal and resynchronization');
    return { pointId };
  } finally {
    for (const client of sockets) client.close();
    await scoped.remove();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'page-subscriptions',
  order: 310,
  run: async ({ url, administrator, client, shared }) => {
    shared.demoPoint = await verifyPageSubscriptions(client, url, administrator);
  },
};
