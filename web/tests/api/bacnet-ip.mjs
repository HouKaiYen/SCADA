import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { startBacnetSlave } from './bacnet-slave.mjs';
import { energyContext, sleep } from './energy-context.mjs';
import { waitFor } from './modbus-slave.mjs';
import { verifyProtocolBindingImport } from './protocol-binding-import.mjs';

export async function verifyBacnetIp(client, url, administrator) {
  const device = createSocket('udp4');
  let received = false;
  device.on('message', () => {
    received = true;
  });
  device.bind(0, '127.0.0.1');
  await once(device, 'listening');
  try {
    const {
      rows: [point],
    } = await client.query(
      `
      WITH device AS (
        INSERT INTO scada_devices (category_code, name, protocol)
        VALUES ('hvac', 'Loopback BACnet device', 'bacnetIp') RETURNING id
      ), endpoint AS (
        INSERT INTO scada_bacnet_devices (device_id, address, port)
        SELECT id, '127.0.0.1', $1 FROM device
      ), point AS (
        INSERT INTO scada_points (device_id, name, enabled)
        SELECT id, 'Present value', true FROM device RETURNING id
      )
      INSERT INTO scada_bacnet_points (point_id, object_type, object_instance, property_id)
      SELECT id, 2, 1, 85 FROM point RETURNING point_id
    `,
      [device.address().port],
    );
    const headers = { Cookie: administrator };
    for (let attempt = 0; attempt < 90; attempt++) {
      const response = await fetch(
        url + '/api/points/' + point.point_id + '/latest',
        { headers },
      );
      if (response.ok) {
        const sample = await response.json();
        assert.equal(received, true);
        assert.equal(sample.value, null);
        assert.equal(sample.quality, 'communicationLost');
        const pointUrl = url + '/api/points/' + point.point_id;
        const bindingUrl = pointUrl + '/binding/bacnet';
        const original = await (await fetch(bindingUrl, { headers })).json();
        const next = { ...original.address, objectInstance: 7 };
        const rebind = (address) =>
          fetch(bindingUrl, {
            method: 'PUT',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              expectedAddress: original.address,
              address,
            }),
          });
        assert.equal((await rebind({ ...next, objectType: 1024 })).status, 400);
        assert.equal((await rebind(next)).status, 200);
        assert.equal((await rebind(next)).status, 409);
        assert.deepEqual(
          (await (await fetch(bindingUrl, { headers })).json()).address,
          next,
        );
        const history = await (
          await fetch(pointUrl + '/history', { headers })
        ).json();
        assert.ok(history.some((item) => item.sampledAt === sample.sampledAt));
        const changes = await (
          await fetch(pointUrl + '/binding/changes', { headers })
        ).json();
        assert.equal(changes[0].address, '2:7:85');
        await verifyProtocolBindingImport(
          url,
          headers,
          point.point_id,
          'bacnet',
          '2:7:85',
          '2:8:85',
        );
        console.log(
          'PASS: point-management / BACnet/IP polling persists timeout quality',
        );
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.fail('BACnet/IP timeout was not persisted.');
  } finally {
    device.close();
  }
}

// OpenSpec add-bacnet-objects / BACnet 控制寫入、交還設備自動控制。只寫入本機假設備。
async function verifyBacnetControl(client, url, administrator) {
  const { send, ok, status, read, createUser, enableSubsystem, cleanup } =
    await energyContext(client, url, administrator);
  // AI-1、AO-1、AV-2、BO-1、BV-1、MSV-1
  const slave = await startBacnetSlave({
    '0:1': 7,
    '1:1': 10,
    '2:2': 20,
    '4:1': 0,
    '5:1': 0,
    '19:1': 1,
  });
  const page = crypto.randomUUID();
  let device;
  const equipment = crypto.randomUUID();
  try {
    await enableSubsystem('hvac');
    await client.query(
      "INSERT INTO site_pages (id, name, sort_order) VALUES ($1, 'bacnet-control-page', 99)",
      [page],
    );
    await client.query(
      "INSERT INTO site_subsystem_pages (subsystem_id, page_id) VALUES ('hvac', $1)",
      [page],
    );
    device = (
      await ok(
        await send('POST', '/api/acquisition/bacnet-devices', {
          name: 'BACnet 控制測試',
          host: '127.0.0.1',
          port: slave.port,
        }),
        201,
      )
    ).id;
    const objects = [
      ['analogInput', 1],
      ['analogOutput', 1],
      ['analogValue', 2],
      ['binaryOutput', 1],
      ['binaryValue', 1],
      ['multiStateValue', 1],
    ].map(([type, instance]) => ({ id: crypto.randomUUID(), type, instance }));
    await ok(
      await send('POST', `/api/acquisition/bacnet-devices/${device}/objects`, {
        objects,
      }),
    );
    await status(
      201,
      await send('POST', '/api/equipment', {
        id: equipment,
        name: 'BACnet 控制設備',
        subsystemId: 'hvac',
        pageId: page,
      }),
    );
    const point = (name, index, decode, more = {}) => ({
      id: crypto.randomUUID(),
      name,
      addressId: objects[index].id,
      decode,
      writable: true,
      feedbackTimeoutMs: 5000,
      ...more,
    });
    const analog = { mode: 'analog', decimalPlaces: 1 };
    const points = {
      sensor: point('溫度', 0, analog, {
        writable: false,
        feedbackTimeoutMs: null,
      }),
      output: point('閥開度', 1, analog),
      setpoint: point('溫度設定', 2, analog),
      start: point('啟停', 3, { mode: 'direct' }),
      inverted: point('反向啟停', 4, { mode: 'direct', invert: true }),
      mode: point(
        '運轉模式',
        5,
        { mode: 'codeMap' },
        {
          states: [
            { code: 1, text: '冷氣' },
            { code: 2, text: '送風' },
          ],
        },
      ),
    };
    await ok(
      await send('PUT', `/api/equipment/${equipment}/points`, {
        revision: 0,
        runPointId: null,
        cardRows: [],
        points: Object.values(points),
      }),
    );
    const latest = async (id) =>
      (
        await client.query(
          'SELECT value, quality FROM scada_point_samples WHERE point_id = $1 ORDER BY sampled_at DESC LIMIT 1',
          [id],
        )
      ).rows[0];
    await waitFor(
      async () => (await latest(points.setpoint.id))?.quality === 'good',
      'BACnet 點位應有讀值',
    );

    const command = (target, body, cookie = administrator) =>
      send('POST', `/api/points/${target.id}/commands`, body, cookie);
    const written = async (target, value, object, tag, raw) => {
      const before = slave.writes.length;
      const result = await ok(await command(target, { value }));
      assert.deepEqual(
        [result.outcome, result.feedback],
        ['written', 'confirmed'],
        target.name,
      );
      assert.deepEqual(
        slave.writes.slice(before),
        [{ object, tag, value: raw, priority: 8 }],
        target.name,
      );
    };
    await written(points.setpoint, 25.5, '2:2', 'real', 25.5);
    await written(points.output, 40, '1:1', 'real', 40);
    await written(points.start, 1, '4:1', 'enumerated', 1);
    await written(points.inverted, 1, '5:1', 'enumerated', 0);
    await written(points.mode, 2, '19:1', 'unsigned', 2);
    console.log(
      'PASS: bacnet control / commands write Present_Value at priority 8 with the object value type',
    );

    const count = slave.writes.length;
    await status(403, await command(points.sensor, { value: 1 }));
    await status(403, await command(points.mode, { value: 3 }));
    await status(403, await command(points.start, { value: 2 }));
    await status(400, await command(points.sensor, { kind: 'release' }));
    await status(
      400,
      await command(points.setpoint, { kind: 'release', value: 1 }),
    );
    await status(
      400,
      await command({ id: crypto.randomUUID() }, { kind: 'release' }),
    );
    assert.equal(slave.writes.length, count, '拒絕的指令不寫入設備');

    const nobody = await createUser('bacnet-watcher', [
      { id: 'hvac', actions: ['view'] },
    ]);
    await status(403, await command(points.setpoint, { value: 1 }, nobody));
    await status(
      403,
      await command(points.setpoint, { kind: 'release' }, nobody),
    );
    const tuner = await createUser('bacnet-tuner', [
      { id: 'hvac', actions: ['view', 'controlSetpoint'] },
    ]);
    await status(403, await command(points.start, { kind: 'release' }, tuner));
    assert.equal(slave.writes.length, count);
    const released = await ok(
      await command(points.setpoint, { kind: 'release' }, tuner),
    );
    assert.deepEqual(
      [released.targetKind, released.outcome, released.feedback],
      ['release', 'written', null],
    );
    await ok(await command(points.start, { kind: 'release' }));
    assert.deepEqual(slave.writes.slice(count), [
      { object: '2:2', tag: 'null', value: null, priority: 8 },
      { object: '4:1', tag: 'null', value: null, priority: 8 },
    ]);
    console.log(
      'PASS: bacnet control / release writes NULL at priority 8 for permitted operators only',
    );

    for (const failure of ['error', 'silent']) {
      slave.fail('2:2', failure);
      for (const body of [{ value: 30 }, { kind: 'release' }]) {
        const before = slave.writes.length;
        const response = await command(points.setpoint, body);
        assert.equal(
          response.status,
          502,
          `${failure} ${JSON.stringify(body)}`,
        );
        assert.equal((await response.json()).outcome, 'failed');
        await sleep(1500);
        assert.equal(slave.writes.length, before + 1, '失敗的寫入不重送');
      }
    }
    slave.fail('2:2', null);
    console.log(
      'PASS: bacnet control / device errors and timeouts are reported without resending',
    );

    const history = await read(
      `/api/control/targets/${points.setpoint.id}/history?kind=control`,
    );
    assert.ok(
      history.some((item) => item.released && item.outcome === 'written'),
    );
    assert.ok(
      history.some((item) => item.released && item.outcome === 'failed'),
    );
    const audit = await read('/api/audit?limit=200');
    assert.ok(
      audit.some(
        (item) =>
          item.operation === 'control.release' &&
          item.targetName?.includes(points.setpoint.name),
      ),
    );
    const snapshot = await read(`/api/screens/page:hvac:${page}/snapshot`);
    assert.deepEqual(
      [...snapshot.releasablePointIds].sort(),
      Object.values(points)
        .filter((item) => item.writable)
        .map((item) => item.id)
        .sort(),
    );
    console.log(
      'PASS: bacnet control / releases appear in history and audit, and the screen lists releasable points',
    );
  } finally {
    await send('DELETE', '/api/equipment/' + equipment);
    await cleanup();
    if (device)
      await send('DELETE', `/api/acquisition/bacnet-devices/${device}`);
    await client.query('DELETE FROM site_subsystem_pages WHERE page_id = $1', [
      page,
    ]);
    await client.query('DELETE FROM site_pages WHERE id = $1', [page]);
    slave.close();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'bacnet-ip',
  seconds: 25,
  order: 330,
  run: async ({ url, administrator, client }) => {
    await verifyBacnetIp(client, url, administrator);
    await verifyBacnetControl(client, url, administrator);
  },
};
