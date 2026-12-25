import assert from 'node:assert/strict';
import { once } from 'node:events';
import { energyContext } from './energy-context.mjs';
import { startSlave } from './equipment-control-points.mjs';
import { addConnection, addModule, waitFor } from './modbus-slave.mjs';
import { openSocket } from './page-subscriptions.mjs';

// 規格 realtime-monitoring「能源管理電表頁」：電表頁與水表頁的快照與即時推送。
async function verifyEnergyLive(client, url, administrator) {
  const { send, status, ok, read, addEquipment, createUser, cleanup } = await energyContext(client, url, administrator);
  const slave = startSlave();
  await once(slave.server, 'listening');
  let connection;
  let moduleId;
  let socket;
  const snapshot = (kind, cookie) => read(`/api/screens/energy:${kind}/snapshot`, cookie);
  try {
    connection = await addConnection(client, slave.server.address().port, 500);
    const module = await addModule(client, connection, 1, 'EL-IO', [0, 1]);
    moduleId = module.id;
    const [electric, water] = [await addEquipment('EL 電表'), await addEquipment('EL 水表')];
    const [power, flow] = [crypto.randomUUID(), crypto.randomUUID()];
    slave.registers.set(0, 120);
    slave.registers.set(1, 7);
    for (const [meter, id, name, address] of [[electric, power, '功率', 0], [water, flow, '瞬間流量', 1]])
      await status(200, await send('PUT', `/api/equipment/${meter}/points`, { revision: 0, runPointId: null, cardRows: [],
        points: [{ id, name, addressId: module.points[address], decode: { mode: 'registers', format: 'uint16' } }] }));
    await ok(await send('PUT', `/api/meters/${water}`,
      { revision: 0, kind: 'water', points: [{ pointId: flow, item: 'flow' }] }));

    // 快照只含該類型的表；格式與子系統頁面相同，不含通訊位址
    const first = await waitFor(async () => {
      const body = await snapshot('electric');
      return body.samples.find(item => item.pointId === power)?.value === 120 && body;
    }, '電表頁讀到 120');
    assert.ok(first.equipment.some(item => item.id === electric));
    assert.ok(!first.equipment.some(item => item.id === water));
    assert.ok(!JSON.stringify(first).includes(module.points[0]));
    const waterPage = await snapshot('water');
    assert.ok(waterPage.equipment.some(item => item.id === water));
    assert.ok(!waterPage.equipment.some(item => item.id === electric));
    await status(404, await send('GET', '/api/screens/energy:gas/snapshot'));
    console.log('PASS: realtime-monitoring / 電表頁與水表頁的快照');

    // 只推送目前畫面的點位
    socket = await openSocket(url, administrator);
    assert.equal((await socket.call('SubscribeScreen', 'energy:electric')).error, undefined);
    slave.registers.set(1, 9);
    slave.registers.set(0, 150);
    const pushed = point => frame => frame.target === 'ScreenPointSamplesChanged'
      && JSON.stringify(frame.arguments).includes(point);
    await socket.wait(frame => pushed(power)(frame) && JSON.stringify(frame.arguments).includes('150'));
    assert.ok(!socket.messages.some(pushed(flow)));
    // 電表改成水表後要求重新讀取
    const meter = await read(`/api/meters/${electric}`);
    socket.messages.length = 0;
    await ok(await send('PUT', `/api/meters/${electric}`, { revision: meter.revision, kind: 'water', points: [] }));
    await socket.wait(frame => frame.target === 'ScreenSnapshotRequired');
    assert.ok((await snapshot('water')).equipment.some(item => item.id === electric));
    console.log('PASS: realtime-monitoring / 電表頁即時推送與設定變更');

    const viewer = await createUser('el-viewer', []);
    await status(403, await send('GET', '/api/screens/energy:electric/snapshot', undefined, viewer));
    const denied = await openSocket(url, viewer);
    try { assert.ok((await denied.call('SubscribeScreen', 'energy:electric')).error); } finally { denied.close(); }
    console.log('PASS: realtime-monitoring / 沒有能源查看權限不能讀取或訂閱');
  } finally {
    socket?.close();
    await cleanup();
    if (moduleId) await send('DELETE', `/api/acquisition/modules/${moduleId}`);
    if (connection) await send('DELETE', `/api/acquisition/connections/${connection}`);
    slave.server.close();
  }
}

export const scenario = {
  name: 'energy-live',
  order: 415,
  run: ({ url, administrator, client }) => verifyEnergyLive(client, url, administrator),
};
