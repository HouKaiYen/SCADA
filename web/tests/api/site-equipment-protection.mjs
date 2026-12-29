import assert from 'node:assert/strict';

// 子系統及頁面變更保護設備（add-equipment-point-mapping 3.2a）。
// 使用其他情境不用的子系統（門禁、對講機），結束後刪除設備並還原案場配置。
export async function verifySiteEquipmentProtection(url, administrator) {
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const send = (method, path, body) => fetch(url + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const read = async () => (await send('GET', '/api/site/configuration')).json();
  const save = body => send('PUT', '/api/site/configuration', body);

  const original = await read();
  const [b1, b2] = [crypto.randomUUID(), crypto.randomUUID()];
  const others = original.subsystems.filter(item => !['access', 'intercom'].includes(item.id)
    && (item.enabled || item.pageIds.length > 0));
  const access = { id: 'access', enabled: true, pageIds: [b1, b2] };
  const intercom = { id: 'intercom', enabled: true, pageIds: [b1] };
  const prepared = await save({
    revision: original.revision,
    pages: [...original.pages, { id: b1, name: '保護-B1' }, { id: b2, name: '保護-B2' }],
    subsystems: [...others, access, intercom],
  });
  assert.equal(prepared.status, 200);
  const before = await prepared.json();

  const create = async (name, subsystemId, pageId) => {
    const id = crypto.randomUUID();
    assert.equal((await send('POST', '/api/equipment', { id, name, subsystemId, pageId })).status, 201);
    return { id, name, subsystemId, pageId };
  };
  const reader = await create('讀卡機 ACS-01', 'access', b1);
  const door = await create('讀卡機 ACS-02', 'access', b1);
  const gate = await create('讀卡機 ACS-03', 'access', b2);

  const listed = (item, subsystemName, pageName, reason) => ({ ...item, subsystemName, pageName, reason });
  const request = (change = {}) => ({
    revision: before.revision, pages: before.pages, subsystems: before.subsystems, ...change,
  });
  const withSubsystem = (id, value) => before.subsystems.map(item => item.id === id ? { ...item, ...value } : item);
  const refused = async (body, equipment, why) => {
    const response = await save(body);
    assert.equal(response.status, 409, why);
    assert.ok(response.headers.get('content-type').startsWith('application/problem+json'), why);
    const problem = await response.json();
    assert.equal(problem.code, 'inUse', why);
    assert.equal(problem.detail, '仍有設備使用中，請先移動或刪除設備。', why);
    assert.deepEqual(problem.equipment, equipment, why);
    assert.deepEqual(await read(), before, why + '：資料與修訂號不變');
  };

  await refused(request({ subsystems: withSubsystem('access', { pageIds: [b2] }) }), [
    listed(reader, '門禁', '保護-B1', 'floor'), listed(door, '門禁', '保護-B1', 'floor'),
  ], '取消仍有設備的頁面');
  console.log('PASS: site-equipment-protection / unassigning a page with equipment is refused and lists it');

  const allAccess = [listed(reader, '門禁', '保護-B1', 'subsystem'), listed(door, '門禁', '保護-B1', 'subsystem'),
    listed(gate, '門禁', '保護-B2', 'subsystem')];
  await refused(request({ subsystems: withSubsystem('access', { enabled: false }) }), allAccess, '停用但保留頁面配置');
  await refused(request({ subsystems: withSubsystem('access', { enabled: false, pageIds: [] }) }), allAccess,
    '停用並取消頁面');
  await refused(request({ subsystems: before.subsystems.filter(item => item.id !== 'access') }), allAccess,
    '請求未列出子系統等同停用');
  console.log('PASS: site-equipment-protection / disabling a subsystem with equipment is refused and lists all of it');

  await refused(request({
    pages: before.pages.filter(page => page.id !== b2),
    subsystems: withSubsystem('access', { pageIds: [b1] }),
  }), [listed(gate, '門禁', '保護-B2', 'floor')], '刪除仍有設備的頁面');
  console.log('PASS: site-equipment-protection / removing a page with equipment is refused, data and revision unchanged');

  // 其他子系統沒有設備的頁面照常可取消；全部移走後原請求成功
  const unrelated = await save(request({ subsystems: withSubsystem('intercom', { enabled: false, pageIds: [] }) }));
  assert.equal(unrelated.status, 200, '沒有設備的子系統可停用');
  const current = await unrelated.json();
  for (const item of [reader, door]) {
    assert.equal((await send('PUT', '/api/equipment/' + item.id,
      { revision: 0, name: item.name, subsystemId: 'access', pageId: b2, showBesidePlan: false })).status, 200);
  }
  const moved = await save({
    revision: current.revision, pages: current.pages,
    subsystems: current.subsystems.map(item => item.id === 'access' ? { ...item, pageIds: [b2] } : item),
  });
  assert.equal(moved.status, 200, '設備移走後可取消頁面');
  console.log('PASS: site-equipment-protection / the same change succeeds once the equipment has moved');

  for (const item of [reader, door, gate]) {
    assert.equal((await send('DELETE', '/api/equipment/' + item.id)).status, 204);
  }
  const restored = await save({
    revision: (await read()).revision, pages: original.pages, subsystems: original.subsystems,
  });
  assert.equal(restored.status, 200, '刪除設備後可停用子系統');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'site-equipment-protection',
  order: 360,
  run: ({ url, administrator }) => verifySiteEquipmentProtection(url, administrator),
};
