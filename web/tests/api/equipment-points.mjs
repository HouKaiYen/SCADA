import assert from 'node:assert/strict';

const json = cookie => ({ Cookie: cookie, 'Content-Type': 'application/json' });

async function login(url, username, password) {
  const response = await fetch(url + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }),
  });
  assert.equal(response.status, 204);
  return response.headers.get('set-cookie').split(';')[0];
}

async function prepareSite(url, administrator) {
  const path = url + '/api/site/configuration';
  const current = await (await fetch(path, { headers: { Cookie: administrator } })).json();
  const [f5, f6] = [crypto.randomUUID(), crypto.randomUUID()];
  const subsystems = current.subsystems.filter(item => item.enabled || item.pageIds.length > 0);
  const saved = await fetch(path, {
    method: 'PUT', headers: json(administrator), body: JSON.stringify({
      revision: current.revision,
      pages: [...current.pages, { id: f5, name: '5F' }, { id: f6, name: '6F' }],
      subsystems: [
        ...subsystems.filter(item => !['hvac', 'ventilation', 'lighting'].includes(item.id)),
        { id: 'hvac', enabled: true, pageIds: [f5, f6] },
        { id: 'ventilation', enabled: true, pageIds: [f5] },
        { id: 'lighting', enabled: false, pageIds: [f6] },
      ],
    }),
  });
  assert.equal(saved.status, 200);
  return { f5, f6 };
}

export async function verifyEquipmentPoints(client, url, administrator) {
  const { f5, f6 } = await prepareSite(url, administrator);
  const operator = await login(url, 'site-operator', 'SiteOperator2026!');
  const send = (method, path, body, cookie = administrator) => fetch(url + path, {
    method, headers: json(cookie), body: body === undefined ? undefined : JSON.stringify(body),
  });
  const errorCodes = async response => {
    assert.equal(response.status, 400);
    return (await response.json()).errors.map(error => error.code);
  };

  assert.equal((await fetch(url + '/api/equipment')).status, 401);
  const ahu = crypto.randomUUID();
  const created = await send('POST', '/api/equipment', { id: ahu, name: '空調箱 AHU-02', subsystemId: 'hvac', pageId: f5 });
  assert.equal(created.status, 201);
  assert.deepEqual(await created.json(), {
    id: ahu, name: '空調箱 AHU-02', subsystemId: 'hvac', pageId: f5, icon: null, showBesidePlan: false,
    firePanel: false, revision: 0, pointCount: 0,
  });
  assert.deepEqual(await errorCodes(await send('POST', '/api/equipment',
    { name: 'EF-01', subsystemId: 'ventilation', pageId: f6 })), ['pageNotConfigured']);
  assert.deepEqual(await errorCodes(await send('POST', '/api/equipment',
    { name: 'L-01', subsystemId: 'lighting', pageId: f6 })), ['subsystemDisabled']);
  assert.deepEqual(await errorCodes(await send('POST', '/api/equipment',
    { name: '  ', subsystemId: 'hvac', pageId: f5 })), ['blank']);
  assert.deepEqual(await errorCodes(await send('POST', '/api/equipment',
    { name: '空調箱 ahu-02 ', subsystemId: 'hvac', pageId: f5 })), ['duplicate']);
  assert.equal((await send('POST', '/api/equipment', { name: 'X', subsystemId: 'hvac', pageId: f5 }, operator)).status, 403);

  const list = async query => (await (await fetch(url + '/api/equipment' + query, { headers: { Cookie: operator } }))
    .json()).map(item => item.id);
  assert.deepEqual(await list('?subsystem=hvac&page=' + f5), [ahu]);
  assert.deepEqual(await list('?page=' + f6), []);
  assert.deepEqual(await list('?subsystem=ventilation'), []);

  const edit = { revision: 0, name: '空調箱 AHU-01', subsystemId: 'hvac', pageId: f6, icon: 'fan', showBesidePlan: true,
    firePanel: false };
  const renamed = await send('PUT', '/api/equipment/' + ahu, edit);
  assert.equal(renamed.status, 200);
  assert.deepEqual(await renamed.json(), { id: ahu, ...edit, revision: 1, pointCount: 0 });
  assert.equal((await send('PUT', '/api/equipment/' + ahu, edit)).status, 409);
  assert.equal((await send('PUT', '/api/equipment/' + ahu, { ...edit, revision: 1 }, operator)).status, 403);

  const spare = crypto.randomUUID();
  assert.equal((await send('POST', '/api/equipment', { id: spare, name: '暫存', subsystemId: 'ventilation', pageId: f5 }))
    .status, 201);
  assert.equal((await send('DELETE', '/api/equipment/' + spare)).status, 204);
  assert.equal((await send('DELETE', '/api/equipment/' + spare)).status, 404);
  console.log('PASS: equipment-points / equipment create, filter, edit, conflict, permission and delete');
  return { ahu, pages: { f5, f6 } };
}
