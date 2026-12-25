import assert from 'node:assert/strict';
import { energyContext } from './energy-context.mjs';

// 規格 equipment-page-placement「受信總機不需要所在頁面」：消防只有點位總表時也能新增。
async function verifyFirePanelPage(client, url, administrator) {
  const { send, status, ok, read, enableSubsystem, cleanup } = await energyContext(client, url, administrator);
  const panel = crypto.randomUUID();
  const body = { name: 'FP 受信總機', subsystemId: 'fire', pageId: null, firePanel: true };
  try {
    await enableSubsystem('fire');
    const created = await ok(await send('POST', '/api/equipment', { id: panel, ...body }), 201);
    assert.deepEqual([created.pageId, created.firePanel], [null, true]);
    const listed = (await read('/api/equipment')).find(item => item.id === panel);
    assert.equal(listed.pageId, null);
    // 一般設備仍需要平面圖頁；受信總機改成一般設備時也一樣
    const plain = await ok(await send('POST', '/api/equipment',
      { id: crypto.randomUUID(), ...body, name: 'FP 泵浦', firePanel: false }), 400);
    assert.match(JSON.stringify(plain.errors.pageId), /平面圖頁/);
    await status(400, await send('PUT', `/api/equipment/${panel}`, { revision: created.revision, ...body, firePanel: false }));
    // 指定的頁面仍須是子系統配置的頁面
    await status(400, await send('PUT', `/api/equipment/${panel}`,
      { revision: created.revision, ...body, pageId: crypto.randomUUID() }));
    console.log('PASS: equipment-page-placement / fire panels need no plan page');
  } finally {
    await send('DELETE', `/api/equipment/${panel}`);
    await cleanup();
  }
}

export const scenario = {
  name: 'fire-panel-page',
  order: 406,
  run: ({ url, administrator, client }) => verifyFirePanelPage(client, url, administrator),
};
