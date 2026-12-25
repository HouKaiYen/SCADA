import assert from 'node:assert/strict';
import { createSubsystemGraphic, roleBody } from './role-fixtures.mjs';

export async function verifyRoleAccess(url, administrator, database) {
  const admin = { Cookie: administrator, 'Content-Type': 'application/json' };
  const request = (path, headers = admin, method = 'GET', body) =>
    fetch(url + path, { headers, method, body: body && JSON.stringify(body) });
  const roles = '/api/roles';
  const role = roles + '/graphic-test';
  const ventilation = await createSubsystemGraphic(database, 'ventilation');
  const power = await createSubsystemGraphic(database, 'power');
  const grant = { id: 'ventilation', actions: ['view'] };
  const update = (body, headers = admin) => request(role, headers, 'PUT', roleBody('Graphics test', body));
  try {
    const builtIn = await (await request(roles)).json();
    assert.deepEqual(builtIn.filter(item => item.isBuiltIn).map(item => item.id), ['administrator', 'engineer', 'operator', 'viewer']);
    // 內建角色的預設權限：管理員、操作員、唯讀全部子系統可查看，管理員另可調整排程與開關連動
    const byId = Object.fromEntries(builtIn.map(item => [item.id, item]));
    const actionsOf = item => item.subsystems.find(entry => entry.id === 'hvac')?.actions.sort();
    assert.deepEqual(actionsOf(byId.viewer), ['view']);
    assert.deepEqual(actionsOf(byId.operator), ['controlSetpoint', 'controlStart', 'controlStop', 'view']);
    assert.deepEqual(actionsOf(byId.administrator),
      ['controlSetpoint', 'controlStart', 'controlStop', 'schedulePublish', 'scheduleTime', 'view']);
    assert.deepEqual(byId.administrator.switches, ['automationSwitch', 'loadSheddingSwitch']);
    assert.deepEqual(byId.operator.switches, []);
    assert.equal(byId.engineer.fullAccess, true);

    assert.equal((await request('/api/accounts/admin/role', admin, 'PUT', { roleId: 'viewer' })).status, 409);
    assert.equal((await request(roles + '/engineer', admin, 'PUT', roleBody('改名'))).status, 409);
    // 沒有查看就沒有其他權限；增刪排程設備須先能調整排程時間；未知子系統與動作被拒
    assert.equal((await update({ subsystems: [{ id: 'ventilation', actions: ['controlStart'] }] })).status, 400);
    assert.equal((await update({ subsystems: [{ id: 'ventilation', actions: ['view', 'scheduleTargets'] }] })).status, 400);
    assert.equal((await update({ subsystems: [{ id: 'nowhere', actions: ['view'] }] })).status, 400);
    assert.equal((await update({ switches: ['everything'] })).status, 400);
    // 設備與點位只有工程人員能改，不提供單獨授權
    assert.equal((await update({ subsystems: [{ id: 'ventilation', actions: ['view', 'configure'] }] })).status, 400);
    assert.equal((await update({ subsystems: [grant] })).status, 200);
    assert.equal((await request('/api/accounts', admin, 'POST', {
      username: 'graphics-user', password: 'GraphicViewer2026!', role: 'viewer',
    })).status, 201);
    const login = await request('/api/sessions', { 'Content-Type': 'application/json' }, 'POST', {
      username: 'graphics-user', password: 'GraphicViewer2026!',
    });
    assert.equal(login.status, 204);
    const viewer = { ...admin, Cookie: login.headers.get('set-cookie').split(';')[0] };
    const page = ventilation.layout;
    const snapshot = `/api/screens/${ventilation.screen}/snapshot`;
    // 唯讀角色預設可查看全部子系統頁面
    assert.equal((await request(page, viewer)).status, 200);
    assert.equal((await update({}, viewer)).status, 403);

    assert.equal((await request('/api/accounts/graphics-user/role', admin, 'PUT', { roleId: 'graphic-test' })).status, 200);
    const capabilities = async () => (await request('/api/capabilities', viewer)).json();
    assert.equal((await capabilities()).roleId, 'graphic-test');
    assert.deepEqual((await capabilities()).subsystems, [{ id: 'ventilation', actions: ['view'] }]);
    for (const path of [page, snapshot]) {
      assert.equal((await request(path, viewer)).status, 200);
    }
    // 其他子系統的頁面，以及子系統未使用的頁面，非工程人員看不到
    assert.equal((await request(power.layout, viewer)).status, 403);
    assert.equal((await request(`/api/screens/${power.screen}/snapshot`, viewer)).status, 403);
    assert.equal((await request(`/api/subsystem-graphics/ventilation/pages/${power.pageId}`, viewer)).status, 403);

    // 撤權後，已登入的工作階段下一個請求立即套用
    assert.equal((await update({})).status, 200);
    assert.deepEqual((await capabilities()).subsystems, []);
    for (const path of [page, snapshot]) {
      assert.equal((await request(path, viewer)).status, 403);
    }
    // 刪除角色：內建角色與仍有帳號使用的角色不可刪除，找不到為 404，未使用的自訂角色可刪除
    assert.equal((await request(roles + '/viewer', admin, 'DELETE')).status, 409);
    assert.equal((await request(roles + '/engineer', admin, 'DELETE')).status, 409);
    assert.equal((await request(role, admin, 'DELETE')).status, 409);
    assert.equal((await request(roles + '/temporary', admin, 'PUT', roleBody('Temporary'))).status, 200);
    assert.equal((await request(roles + '/temporary', viewer, 'DELETE')).status, 403);
    assert.equal((await request(roles + '/temporary', admin, 'DELETE')).status, 200);
    assert.equal((await request(roles + '/temporary', admin, 'DELETE')).status, 404);
    // 角色名稱不可與其他角色重複（忽略大小寫）
    assert.equal((await request(roles + '/duplicate', admin, 'PUT', roleBody('graphics TEST'))).status, 409);
    console.log('PASS: role-permissions / subsystem page isolation, built-in defaults, active session revocation, and last engineer');
  } finally {
    await ventilation.remove();
    await power.remove();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'role-access',
  order: 180,
  run: async ({ url, administrator, client }) => {
    await verifyRoleAccess(url, administrator, client);
  },
};
