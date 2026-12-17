import assert from 'node:assert/strict';

const subsystemIds = ['hvac', 'power', 'energy', 'lighting', 'intercom', 'ventilation', 'water', 'safety', 'fire',
  'parking', 'elevator', 'surveillance', 'access'];

export async function verifySiteConfiguration(url, administrator) {
  const path = url + '/api/site/configuration';
  const json = cookie => ({ Cookie: cookie, 'Content-Type': 'application/json' });
  const read = async cookie => {
    const response = await fetch(path, { headers: { Cookie: cookie } });
    assert.equal(response.status, 200);
    return response.json();
  };
  const save = (cookie, body) => fetch(path, { method: 'PUT', headers: json(cookie), body: JSON.stringify(body) });
  const login = async (username, password, role) => {
    assert.equal((await fetch(url + '/api/auth/accounts', {
      method: 'POST', headers: json(administrator), body: JSON.stringify({ username, password, role }),
    })).status, 201);
    const response = await fetch(url + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }),
    });
    assert.equal(response.status, 204);
    return response.headers.get('set-cookie').split(';')[0];
  };

  assert.equal((await fetch(path)).status, 401);
  const initial = await read(administrator);
  assert.equal(initial.revision, 0);
  assert.deepEqual(initial.pages, []);
  assert.deepEqual(initial.subsystems, subsystemIds.map(id => ({ id, enabled: false, pageIds: [] })));

  const [b1, f1, f2] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  const configuration = {
    revision: 0,
    pages: [{ id: b1, name: 'B1' }, { id: f1, name: ' 1F ' }, { id: f2, name: '冰水系統圖' }],
    subsystems: [
      { id: 'parking', enabled: true, pageIds: [b1] },
      { id: 'hvac', enabled: true, pageIds: [f1, f2] },
      { id: 'lighting', enabled: false, pageIds: [f1] },
    ],
  };
  const saved = await save(administrator, configuration);
  assert.equal(saved.status, 200);
  const expected = {
    revision: 1,
    pages: [{ id: b1, name: 'B1' }, { id: f1, name: '1F' }, { id: f2, name: '冰水系統圖' }],
    subsystems: subsystemIds.map(id => ({
      id,
      enabled: id === 'parking' || id === 'hvac',
      pageIds: id === 'parking' ? [b1] : id === 'hvac' ? [f1, f2] : id === 'lighting' ? [f1] : [],
    })),
  };
  assert.deepEqual(await saved.json(), expected);
  const engineer = await login('site-engineer', 'SiteEngineer2026!', 'engineer');
  assert.deepEqual(await read(engineer), expected, '另一工作階段讀到新設定');
  console.log('PASS: site-floor-config / blank initial configuration and save visible to another session');

  const operator = await login('site-operator', 'SiteOperator2026!', 'operator');
  assert.equal((await save(operator, { ...configuration, revision: 1 })).status, 403);
  assert.deepEqual(await read(administrator), expected, '操作員修改後資料不變');

  const next = { revision: 1, pages: expected.pages, subsystems: configuration.subsystems };
  const rejected = async (body, error) => {
    const response = await save(administrator, body);
    assert.equal(response.status, 400, JSON.stringify(error));
    const payload = await response.json();
    assert.ok(payload.errors.some(item => Object.entries(error).every(([key, value]) =>
      JSON.stringify(item[key]) === JSON.stringify(value))), JSON.stringify(payload));
  };
  await rejected({ ...next, pages: [...next.pages, { id: crypto.randomUUID(), name: '  ' }] }, { code: 'blank' });
  await rejected({ ...next, pages: [...next.pages, { id: crypto.randomUUID(), name: ' b1' }] },
    { code: 'duplicate' });
  await rejected({ ...next, subsystems: [...next.subsystems, { id: 'spaceship', enabled: true, pageIds: [b1] }] },
    { target: 'subsystem', id: 'spaceship', code: 'unknownSubsystem' });
  await rejected({ ...next, subsystems: [{ id: 'parking', enabled: true, pageIds: [crypto.randomUUID()] }] },
    { target: 'subsystem', id: 'parking', code: 'unknownPage' });
  await rejected({ ...next, subsystems: [...next.subsystems, { id: 'water', enabled: true, pageIds: [] }] },
    { target: 'subsystem', id: 'water', code: 'noPages' });
  await rejected({ ...next, pages: next.pages.filter(page => page.id !== f1) },
    { target: 'page', id: f1, code: 'inUse', subsystems: ['hvac', 'lighting'] });
  assert.deepEqual(await read(administrator), expected, '驗證錯誤後資料不變');

  const renamed = {
    revision: 1,
    pages: [{ id: f1, name: 'B1' }, { id: b1, name: '1F' }],
    subsystems: [{ id: 'parking', enabled: true, pageIds: [b1, f1] }],
  };
  const swapped = await save(administrator, renamed);
  assert.equal(swapped.status, 200, '頁面互換名稱並刪除已取消配置的頁面');
  const swappedBody = await swapped.json();
  assert.equal(swappedBody.revision, 2);
  assert.deepEqual(swappedBody.pages, renamed.pages);
  assert.equal((await save(administrator, renamed)).status, 409, '舊 revision');
  assert.equal((await read(administrator)).revision, 2);
  console.log('PASS: site-floor-config / operator 403, validation 400 and stale revision 409 keep data');

  const audit = await (await fetch(url + '/api/audit?limit=200', { headers: { Cookie: administrator } })).json();
  for (const outcome of ['200', '400', '403', '409']) {
    assert.ok(audit.some(event => event.operation === 'site.configuration.save' && event.outcome === outcome),
      'audit ' + outcome);
  }
  console.log('PASS: site-floor-config / audit records accepted and rejected saves');
  return { pages: { b1, f1 } };
}
