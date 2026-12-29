import assert from 'node:assert/strict';
import { startBacnetSlave } from './bacnet-slave.mjs';
import { energyContext } from './energy-context.mjs';
import { waitFor } from './modbus-slave.mjs';
import { openSocket } from './page-subscriptions.mjs';

const root = '/api/acquisition/bacnet-devices';
const writeProperty = 15;

// OpenSpec add-communication-connections / 位址原始值：BACnet 物件。
async function verifyBacnetReadings(client, url, administrator) {
  const { send, ok, status, read, addEquipment, createUser, cleanup } =
    await energyContext(client, url, administrator);
  const values = { '0:1': 7.5, '3:1': 1, '19:1': 2 };
  const slave = await startBacnetSlave(values);
  const socket = await openSocket(url, administrator);
  const devices = [];
  try {
    const device = await ok(
      await send('POST', root, {
        name: '讀值測試主機',
        host: '127.0.0.1',
        port: slave.port,
      }),
      201,
    );
    devices.push(device.id);
    const ids = Object.fromEntries(
      ['AI-1', 'AI-9', 'BI-1', 'MSV-1'].map((ref) => [
        ref,
        crypto.randomUUID(),
      ]),
    );
    await ok(
      await send('POST', `${root}/${device.id}/objects`, {
        objects: [
          { id: ids['AI-1'], type: 'analogInput', instance: 1 },
          { id: ids['AI-9'], type: 'analogInput', instance: 9 },
          { id: ids['BI-1'], type: 'binaryInput', instance: 1 },
          { id: ids['MSV-1'], type: 'multiStateValue', instance: 1 },
        ],
      }),
    );
    const path = `${root}/${device.id}/readings`;
    const readings = async () =>
      Object.fromEntries(
        (await read(path)).map((item) => [item.addressId, item]),
      );

    // 尚未分配為點位的物件也讀得到；一個物件沒回應不影響其他物件
    const first = await readings();
    assert.deepEqual(
      [
        first[ids['AI-1']].value,
        first[ids['BI-1']].value,
        first[ids['MSV-1']].value,
      ],
      [7.5, 1, 2],
    );
    assert.deepEqual(
      [first[ids['AI-9']].value, first[ids['AI-9']].fault],
      [undefined, { kind: 'timeout' }],
    );
    assert.ok(Date.parse(first[ids['AI-1']].readAt));
    const {
      rows: [stored],
    } = await client.query(
      'SELECT count(*)::int AS samples FROM scada_point_samples WHERE point_id = ANY($1)',
      [Object.values(ids)],
    );
    const {
      rows: [enabled],
    } = await client.query(
      'SELECT count(*)::int AS points FROM scada_points WHERE id = ANY($1) AND enabled',
      [Object.values(ids)],
    );
    assert.deepEqual([stored.samples, enabled.points], [0, 0]);
    assert.ok(!slave.requests.includes(writeProperty));
    console.log(
      'PASS: bacnet-readings / unused objects show their present value without being saved or enabled',
    );

    // 展開期間即時推送，只送有變化的物件
    assert.equal(
      (await socket.call('SubscribeScreen', `diagnostic:${device.id}`)).error,
      undefined,
    );
    const next = async () =>
      (await socket.wait((frame) => frame.target === 'ModuleReadingsChanged'))
        .arguments[0];
    const initial = await next();
    assert.equal(initial.moduleId, device.id);
    assert.equal(initial.changes.length, 4);
    values['0:1'] = 8.25;
    assert.deepEqual((await next()).changes, [
      { addressId: ids['AI-1'], value: 8.25 },
    ]);
    console.log(
      'PASS: bacnet-readings / open object tables receive only changed values',
    );

    // 已分配的物件沿用採集結果
    const equipment = await addEquipment('BACnet 讀值設備');
    await ok(
      await send('PUT', `/api/equipment/${equipment}/points`, {
        revision: 0,
        runPointId: null,
        cardRows: [],
        points: [
          {
            id: crypto.randomUUID(),
            name: '溫度',
            addressId: ids['AI-1'],
            decode: { mode: 'analog', decimalPlaces: 1 },
          },
        ],
      }),
    );
    values['0:1'] = 9.5;
    await waitFor(
      async () => (await readings())[ids['AI-1']].value === 9.5,
      '採集中的物件顯示最新值',
    );
    console.log(
      'PASS: bacnet-readings / assigned objects show the sampled value',
    );

    // 停用的設備不讀取；沒有的設備 404；未登入 401、操作員 403
    await client.query(
      'UPDATE scada_bacnet_devices SET enabled = false WHERE device_id = $1',
      [device.id],
    );
    assert.ok(
      Object.values(await readings()).every(
        (item) => item.fault.kind === 'disabled',
      ),
    );
    await status(
      404,
      await send('GET', `${root}/${crypto.randomUUID()}/readings`),
    );
    await status(401, await send('GET', path, undefined, ''));
    const operator = await createUser('bacnet-readings-viewer', [
      { id: 'energy', actions: ['view'] },
    ]);
    await status(403, await send('GET', path, undefined, operator));
    console.log(
      'PASS: bacnet-readings / disabled devices are not read and operators are refused',
    );
  } finally {
    socket.close();
    await cleanup();
    for (const id of devices) await send('DELETE', `${root}/${id}`);
    slave.close();
  }
}

export const scenario = {
  name: 'bacnet-readings',
  order: 332,
  run: ({ url, administrator, client }) =>
    verifyBacnetReadings(client, url, administrator),
};
