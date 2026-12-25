import assert from 'node:assert/strict';
import { addConnection, addModule, sleep, startSlave, waitFor } from './modbus-slave.mjs';
import { openSocket } from './page-subscriptions.mjs';

/**
 * OpenSpec add-equipment-point-mapping / 以 DI 回報樓層的電梯：兩個樓層 DI 同時為 1 時，
 * 監控快照與即時推送帶出組合位元（不可判定）；來源通訊中斷不帶組合位元；未定義組合不產生也不解除警報。
 */
async function verifyElevator({ url, administrator, client }) {
  const send = (method, path, body) => fetch(url + path, {
    method, headers: { Cookie: administrator, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = async (path) => (await send('GET', path)).json();
  const ok = async (method, path, body, status = 200) => {
    const response = await send(method, path, body);
    assert.equal(response.status, status, await response.clone().text());
  };

  // 10011–10014 依序為 B1、1F、2F、3F
  const state = { floors: '0010', silent: false };
  const slave = await startSlave((unit, address) =>
    state.silent ? 'silent' : Number(state.floors[address - 10] ?? 0));
  let socket;
  try {
    const connection = await addConnection(client, slave.port);
    const module = await addModule(client, connection, 1, 'IO-LIFT', []);
    const addresses = [];
    for (let offset = 10; offset < 14; offset++) {
      const { rows: [point] } = await client.query(`
        WITH point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
        INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, 'discreteInput', $3 FROM point
        RETURNING point_id`, [module.id, `IO-LIFT DI ${offset}`, offset]);
      addresses.push(point.point_id);
    }

    const site = await json('/api/site/configuration');
    const existing = site.subsystems.find((item) => item.id === 'elevator');
    let pageId = existing?.enabled ? existing.pageIds[0] : undefined;
    if (!pageId) {
      pageId = crypto.randomUUID();
      await ok('PUT', '/api/site/configuration', {
        revision: site.revision,
        pages: [...site.pages, { id: pageId, name: 'B1-elevator' }],
        subsystems: [...site.subsystems.filter((item) => item.id !== 'elevator' && (item.enabled || item.pageIds.length)),
          { ...existing, id: 'elevator', enabled: true, pageIds: [pageId] }],
      });
    }
    const equipment = { id: crypto.randomUUID(), name: '客梯 1', subsystemId: 'elevator', pageId };
    await ok('POST', '/api/equipment', equipment, 201);
    const path = `/api/equipment/${equipment.id}`;
    const point = crypto.randomUUID();
    await ok('PUT', path + '/points', {
      revision: 0, runPointId: null, cardRows: [], points: [{ id: point, name: '樓層', addressId: addresses[0],
        decode: { mode: 'bitCombo', additionalAddressIds: addresses.slice(1) },
        states: [{ code: 8, text: 'B1', level: 3 }, { code: 4, text: '1F' }, { code: 2, text: '2F' }, { code: 1, text: '3F' }],
        alarm: { enabled: true, condition: 'code', text: '', level: 3 } }],
    });

    const screen = `page:elevator:${pageId}`;
    const current = async () => (await json(`/api/screens/${screen}/snapshot`)).samples.find((item) => item.pointId === point);
    const events = () => json(`/api/alarms?state=all&equipmentId=${equipment.id}`);
    const shows = (expected, description) => waitFor(async () => {
      const sample = await current();
      return sample?.value === expected.value && sample.quality === expected.quality && sample.bits === expected.bits
        ? sample : undefined;
    }, description, 150);
    const floor2 = { value: 2, quality: 'good', bits: null };
    const undetermined = (bits) => ({ value: null, quality: 'indeterminate', bits });
    await shows(floor2, '2F 的組合值');

    socket = await openSocket(url, administrator);
    assert.equal((await socket.call('SubscribeScreen', screen)).error, undefined);
    const pushed = async (expected) => {
      const matches = (sample) => sample.pointId === point && sample.quality === expected.quality
        && sample.value === expected.value && sample.bits === expected.bits;
      const frame = await socket.wait((item) => item.target === 'ScreenPointSamplesChanged'
        && item.arguments[0].changes.some(matches));
      return frame.arguments[0].changes.find(matches);
    };

    state.floors = '0110';
    const first = await pushed(undetermined('0110'));
    assert.equal((await shows(undetermined('0110'), '快照帶出組合位元')).version, first.version);
    // 兩個未定義組合之間的變化也要推送，且版本較新
    state.floors = '0111';
    assert.ok((await pushed(undetermined('0111'))).version > first.version);
    // 來源通訊中斷是無法讀取，不是未定義組合
    state.silent = true;
    await pushed(undetermined(null));
    await shows(undetermined(null), '通訊中斷不帶組合位元');
    state.silent = false;
    await pushed(undetermined('0111'));
    assert.deepEqual(await events(), [], '未定義組合與通訊中斷都不產生警報');

    state.floors = '1000';
    const raised = await waitFor(async () => (await events()).find((item) => item.stateText === 'B1'), 'B1 警報', 150);
    assert.equal(raised.recoveredAt, null);
    state.floors = '1100';
    await shows(undetermined('1100'), 'B1 之後的未定義組合');
    await sleep(2500);
    const definedAt = Date.now();
    state.floors = '0010';
    const recovered = await waitFor(async () => (await events()).find((item) => item.recoveredAt !== null),
      '回到有定義的組合後警報恢復', 150);
    assert.equal(recovered.id, raised.id);
    assert.ok(Date.parse(recovered.recoveredAt) >= definedAt, '未定義組合期間不解除警報');
    assert.equal((await events()).length, 1);
    await ok('DELETE', path, undefined, 204);
  } finally {
    socket?.close();
    await slave.close();
  }
  console.log('PASS: bit-combo-undetermined / two floor inputs push the raw bits without raising or clearing alarms');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'bit-combo-undetermined',
  order: 246,
  run: verifyElevator,
};
