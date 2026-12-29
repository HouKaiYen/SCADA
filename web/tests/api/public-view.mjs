import assert from 'node:assert/strict';
import { request } from 'node:http';
import { roleBody, unthrottled } from './role-fixtures.mjs';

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
    const response = await unthrottled(() => api('/api/sessions', undefined, 'POST', { username, password }));
    assert.equal(response.status, 204);
    return response.headers.get('set-cookie').split(';')[0];
  };
  const engineer = await signIn('public-view-engineer');
  const staff = await signIn('public-view-staff');
  await database.query(
    `INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ('water', true, 0), ('safety', false, 0)
     ON CONFLICT (id) DO UPDATE SET enabled = EXCLUDED.enabled`);

  const initial = await json(await api(path, engineer));
  assert.deepEqual([initial.subsystems, initial.networks, initial.externalEntry], [[], [], false]);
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
    `SELECT actor FROM scada_audit_events
     WHERE operation = 'site.public-view.save' AND status_code = 200`);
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


async function publicViewSettings(api, engineer, subsystems, networks, externalEntry = false) {
  const { revision } = await json(await api(path, engineer));
  return json(await api(path, engineer, 'PUT', { revision, subsystems, networks, externalEntry }));
}

const internal = { network: '192.168.1.0/24', excluded: false };
const loopbackExcluded = { network: '127.0.0.1', excluded: true };

async function engineerCookie(api) {
  const response = await unthrottled(() => api('/api/sessions', undefined, 'POST', { username: 'public-view-engineer', password }));
  assert.equal(response.status, 204);
  return response.headers.get('set-cookie').split(';')[0];
}

async function verifySource({ url }) {
  const api = client(url);
  const engineer = await engineerCookie(api);
  const open = async (headers = {}) => (await json(await fetch(url + '/api/visitor-access', { headers }))).subsystems;
  const enter = cookie => api('/api/visitor-sessions', cookie, 'POST');

  await publicViewSettings(api, engineer, ['water'], []);
  assert.deepEqual(await open(), []);
  assert.equal((await enter()).status, 401);
  console.log('PASS: always-on-monitoring / 沒有內部網段時所有人都要登入');

  await publicViewSettings(api, engineer, ['water'], [internal]);
  assert.deepEqual(await open(), ['water']);
  assert.equal((await enter()).status, 204);
  // 重新啟動前遺留的登入 Cookie 由「免登入查看」清除
  const cleared = await enter('__Host-scada-session=stale');
  assert.equal(cleared.status, 204);
  assert.match(cleared.headers.get('set-cookie') ?? '', /^__Host-scada-session=;/);
  console.log('PASS: always-on-monitoring / 內部網路的訪客：只回開放的子系統');

  await publicViewSettings(api, engineer, ['water'], [internal, loopbackExcluded]);
  assert.deepEqual(await open(), []);
  assert.equal((await enter()).status, 401);
  for (const header of ['X-Real-IP', 'True-Client-IP', 'CF-Connecting-IP'])
    assert.deepEqual(await open({ [header]: '192.168.1.20' }), [], header);
  for (const header of ['X-Forwarded-For', 'Forwarded']) {
    const forged = await fetch(url + '/api/visitor-access', { headers: { [header]: '192.168.1.20' } });
    assert.equal(forged.status, 403, header);
  }
  console.log('PASS: always-on-monitoring / 偽造來源：自行帶入的轉送標頭不影響判斷');

  await publicViewSettings(api, engineer, [], []);
}

const port = () => Number(process.env.SCADA_BDD_PORT ?? '5080');
const publicIp = '198.51.100.7';
const proxyKey = 'p'.repeat(48);
const router = '192.168.1.1';

/** 模擬對外入口（反向代理）：路由器把外部連線的來源改成自己的內部位址。 */
function throughProxy(target, { method = 'GET', cookie } = {}) {
  return new Promise((resolve, reject) => {
    const outgoing = request({ host: '127.0.0.1', port: port(), path: target, method, headers: {
      Host: publicIp, 'X-Scada-Proxy-Key': proxyKey, 'X-Forwarded-For': router, 'X-Forwarded-Proto': 'https',
      ...(cookie ? { Cookie: cookie } : {}),
    } }, response => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, text }));
    });
    outgoing.on('error', reject);
    outgoing.end();
  });
}

async function verifyExternalEntry({ url }) {
  const api = client(url);
  const engineer = await engineerCookie(api);
  await publicViewSettings(api, engineer, ['water'], [internal]);
  assert.deepEqual((await json(await api('/api/visitor-access'))).subsystems, ['water']);
  const access = await throughProxy('/api/visitor-access');
  assert.equal(access.status, 200);
  assert.deepEqual(JSON.parse(access.text).subsystems, []);
  assert.equal((await throughProxy('/api/visitor-sessions', { method: 'POST' })).status, 401);
  // 規格 tray-icon：外部入口雖由本機連入，未登入仍不可讀取主機詳細資訊
  assert.equal((await throughProxy('/api/host-status')).status, 401);
  assert.equal((await throughProxy('/api/site/configuration')).status, 401);
  console.log('PASS: always-on-monitoring / 路由器轉發：經對外入口預設要登入');

  // 另外開啟後，經對外入口只看得到開放的子系統，仍不能控制或確認
  await publicViewSettings(api, engineer, ['water'], [], true);
  assert.deepEqual(JSON.parse((await throughProxy('/api/visitor-access')).text).subsystems, ['water']);
  assert.equal((await throughProxy('/api/visitor-sessions', { method: 'POST' })).status, 204);
  const site = await throughProxy('/api/site/configuration');
  assert.equal(site.status, 200);
  assert.deepEqual(JSON.parse(site.text).subsystems.map(item => item.id), ['water']);
  const nowhere = crypto.randomUUID();
  for (const [target, method] of [['/api/site/public-view', 'GET'], ['/api/alarms/' + nowhere + '/acknowledgement', 'PUT'],
    ['/api/control/interlocks/' + nowhere + '/draft', 'PUT']])
    assert.equal((await throughProxy(target, { method })).status, 401, target);
  // 開關只影響對外入口：沒有內部網段時，直接連入仍要登入
  assert.deepEqual((await json(await api('/api/visitor-access'))).subsystems, []);
  console.log('PASS: always-on-monitoring / 開啟外部入口免登入查看：只看開放的子系統');

  await publicViewSettings(api, engineer, ['water'], []);
  assert.deepEqual(JSON.parse((await throughProxy('/api/visitor-access')).text).subsystems, []);
  await publicViewSettings(api, engineer, [], []);
}

export const scenario = [{
  name: '免登入查看：設定',
  order: 1000,
  run: verifySettings,
}, {
  name: '免登入查看：來源判斷',
  order: 1010,
  run: verifySource,
}, {
  name: '免登入查看：對外入口',
  phase: 'afterRestart',
  order: 1000,
  settings: () => ({
    Deployment__Proxy__PublicIp: publicIp,
    Deployment__Proxy__BackendPort: String(port()),
    Deployment__Proxy__SharedKey: proxyKey,
    Deployment__AllowedNetworks__0: '192.168.1.0/24',
  }),
  run: verifyExternalEntry,
}];
