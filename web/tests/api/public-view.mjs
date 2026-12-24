import assert from 'node:assert/strict';
import { roleBody } from './role-fixtures.mjs';

const password = 'PublicViewStaff2026!';
const path = '/api/site/public-view';

const client = url => (target, cookie, method = 'GET', body) => fetch(url + target, {
  method,
  headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});

const json = async (response, status = 200) => {
  assert.equal(response.status, status, await response.clone().text());
  return response.json();
};

async function verifySettings({ url, client: database, administrator }) {
  const api = client(url);
  assert.equal((await api('/api/accounts', administrator, 'POST',
    { username: 'public-view-engineer', password, role: 'engineer' })).status, 201);
  assert.equal((await api('/api/roles/public-view-staff', administrator, 'PUT',
    roleBody('Public view staff'))).status, 200);
  assert.equal((await api('/api/accounts', administrator, 'POST',
    { username: 'public-view-staff', password, role: 'public-view-staff' })).status, 201);
  const signIn = async username => {
    const response = await api('/api/sessions', undefined, 'POST', { username, password });
    assert.equal(response.status, 204);
    return response.headers.get('set-cookie').split(';')[0];
  };
  const engineer = await signIn('public-view-engineer');
  const staff = await signIn('public-view-staff');
  await database.query(
    `INSERT INTO site_subsystems (id, enabled, sort_order) VALUES ('water', true, 0), ('safety', false, 0)
     ON CONFLICT (id) DO UPDATE SET enabled = EXCLUDED.enabled`);

  const initial = await json(await api(path, engineer));
  assert.deepEqual([initial.subsystems, initial.networks], [[], []]);
  assert.equal((await api(path)).status, 401);
  assert.equal((await api(path, staff)).status, 403);
  assert.equal((await api(path, staff, 'PUT', { revision: 0, subsystems: [], networks: [] })).status, 403);
  console.log('PASS: always-on-monitoring / 免登入查看預設全部關閉，只有工程人員可讀寫');

  const save = body => api(path, engineer, 'PUT', body);
  const saved = await json(await save({ revision: initial.revision, subsystems: ['water'], networks: [
    { network: '192.168.1.0/24', excluded: false },
    { network: '192.168.1.1', excluded: true, description: '路由器' },
  ] }));
  assert.equal(saved.revision, initial.revision + 1);
  assert.deepEqual(saved.subsystems, ['water']);
  assert.deepEqual(saved.networks, [
    { network: '192.168.1.0/24', excluded: false, description: '' },
    { network: '192.168.1.1/32', excluded: true, description: '路由器' },
  ]);

  for (const [body, field] of [
    [{ subsystems: ['water'], networks: [{ network: '192.168.1.300/24', excluded: false }] }, 'networks[0].network'],
    [{ subsystems: ['safety'], networks: [] }, 'subsystems[0]'],
    [{ subsystems: ['nowhere'], networks: [] }, 'subsystems[0]'],
    [{ subsystems: [], networks: [{ network: '10.0.0.0/8', excluded: false },
      { network: '10.1.2.3/8', excluded: false }] }, 'networks[1].network'],
  ]) {
    const response = await save({ revision: saved.revision, ...body });
    const text = await response.text();
    assert.equal(response.status, 400, text);
    assert.ok(text.includes(field), text);
  }
  assert.ok((await (await save({ revision: saved.revision, subsystems: [],
    networks: [{ network: '192.168.1.300/24', excluded: false }] })).text()).includes('192.168.1.300/24'));
  assert.equal((await save({ revision: initial.revision, subsystems: [], networks: [] })).status, 409);
  assert.equal((await save({ revision: saved.revision })).status, 400);
  assert.deepEqual(await json(await api(path, engineer)), saved);
  console.log('PASS: always-on-monitoring / 網段格式錯誤：拒絕並指出該網段，原設定不變');

  const { rows } = await database.query(
    `SELECT "Actor" AS actor FROM scada_audit_events
     WHERE "Operation" = 'site.public-view.save' AND "StatusCode" = 200`);
  assert.deepEqual(rows.map(row => row.actor), ['public-view-engineer']);
  console.log('PASS: always-on-monitoring / 免登入查看設定寫入設定變更紀錄');

  // 停用子系統一併取消開放，重新啟用不會自己再公開。
  const site = await json(await api('/api/site/configuration', engineer));
  const toggled = enabled => ({ revision: undefined,
    pages: site.pages.map(page => ({ id: page.id, name: page.name, planId: page.planId })),
    subsystems: site.subsystems.map(item => ({ id: item.id,
      enabled: item.id === 'water' ? enabled : item.enabled, pageIds: item.pageIds })) });
  const water = site.subsystems.find(item => item.id === 'water');
  if (water.pageIds.length === 0) {
    const pageId = crypto.randomUUID();
    site.pages.push({ id: pageId, name: 'public-view-water', planId: null });
    water.pageIds = [pageId];
  }
  const disabled = await json(await api('/api/site/configuration', engineer, 'PUT',
    { ...toggled(false), revision: site.revision, removeLayouts: true }));
  await json(await api('/api/site/configuration', engineer, 'PUT',
    { ...toggled(true), revision: disabled.revision }));
  assert.deepEqual((await json(await api(path, engineer))).subsystems, []);
  console.log('PASS: always-on-monitoring / 停用子系統一併取消開放');

  const { revision } = await json(await api(path, engineer));
  await json(await save({ revision, subsystems: [], networks: [] }));
}

export const scenario = [{ name: '免登入查看：設定', order: 1000, run: verifySettings }];
