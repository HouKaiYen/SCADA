import assert from 'node:assert/strict';
import { energyContext } from './energy-context.mjs';

// 規格 equipment-page-placement「所在頁面可以是點位總表」：選了總表的設備不放平面圖。
async function verifyBoardHomeEquipment(client, url, administrator) {
  const { send, status, ok, read, enableSubsystem, cleanup } = await energyContext(client, url, administrator);
  const site = () => read('/api/site/configuration');
  const original = await site();
  const saveSite = async (pages, subsystems) => ok(await send('PUT', '/api/site/configuration',
    { revision: (await site()).revision, pages, subsystems, removeLayouts: true }));
  const page = Object.fromEntries(['first', 'second', 'home', 'other'].map(key => [key, crypto.randomUUID()]));
  const added = [{ id: page.first, name: 'BH 總表一', kind: 'board' }, { id: page.second, name: 'BH 總表二', kind: 'board' },
    { id: page.home, name: 'BH 所在頁' }, { id: page.other, name: 'BH 另一頁' }];
  const equipment = crypto.randomUUID();
  const body = { name: 'BH 受信總機', subsystemId: 'fire' };
  const path = '/api/equipment/' + equipment;
  const listed = async () => (await read('/api/equipment')).find(item => item.id === equipment);
  const layout = `/api/subsystem-graphics/fire/pages/${page.home}`;
  try {
    await enableSubsystem('fire');
    await saveSite([...original.pages, ...added], original.subsystems.map(item => item.id === 'fire'
      ? { id: 'fire', enabled: true, pageIds: added.map(entry => entry.id) } : item));

    const missing = await ok(await send('POST', '/api/equipment', { id: equipment, ...body }), 400);
    assert.match(JSON.stringify(missing.errors.pageId), /所在的頁面/);
    const created = await ok(await send('POST', '/api/equipment', { id: equipment, ...body, pageId: page.first }), 201);
    assert.equal(created.pageId, page.first);
    assert.equal('firePanel' in created, false);
    const rejected = await ok(await send('PUT', path + '/placements',
      { placements: [{ subsystemId: 'fire', pageId: page.home }] }), 400);
    assert.match(JSON.stringify(rejected.errors.placements), /只能放上點位總表/);

    // 改到平面圖頁後擺放標記並另外放置；改回總表時一併移除
    const planned = await ok(await send('PUT', path, { ...body, pageId: page.home, revision: created.revision }));
    await ok(await send('PUT', path + '/placements', { placements: [{ subsystemId: 'fire', pageId: page.other }] }));
    await ok(await send('PUT', layout, { version: 0, lights: [], positions: [{ equipmentId: equipment, x: 10, y: 20 }] }));
    await ok(await send('PUT', path, { ...body, pageId: page.second, revision: planned.revision }));
    assert.deepEqual((await listed()).placements, []);
    assert.deepEqual((await read(layout)).positions, []);
    console.log('PASS: equipment-page-placement / board home equipment stays off floor plans');
  } finally {
    await send('DELETE', path);
    await saveSite(original.pages, original.subsystems);
    await cleanup();
  }
}

export const scenario = {
  name: 'board-home-equipment',
  order: 406,
  run: ({ url, administrator, client }) => verifyBoardHomeEquipment(client, url, administrator),
};
