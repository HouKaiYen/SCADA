import assert from 'node:assert/strict';

export async function verifyPointBinding(url, administrator) {
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const graphic = '/api/graphics/demo-fan';
  const page = await (await fetch(url + graphic, { headers })).json();
  const pointId = page.placements[0].pointId;
  const base = url + '/api/points/' + pointId;
  const binding = base + '/binding';
  const previous = await (await fetch(binding, { headers })).json();
  const history = await (await fetch(base + '/history', { headers })).json();
  const save = (address, session = headers) => fetch(binding, {
    method: 'PUT', headers: session, body: JSON.stringify({ expectedAddress: previous.address, address }),
  });
  const login = await fetch(url + '/api/sessions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'control-viewer', password: 'ControlViewer2026!' }),
  });
  assert.equal(login.status, 204);
  const viewer = { ...headers, Cookie: login.headers.get('set-cookie').split(';')[0] };
  assert.equal((await save('blocked', viewer)).status, 403);
  assert.equal((await save('control-test-Run')).status, 409);
  assert.equal((await (await fetch(binding, { headers })).json()).address, previous.address);

  const attempts = [crypto.randomUUID(), crypto.randomUUID()];
  const responses = await Promise.all(attempts.map(address => save(address)));
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  const updated = await responses.find(response => response.ok).json();
  assert.equal(updated.pointId, pointId);
  assert.ok(attempts.includes(updated.address));
  assert.equal((await (await fetch(url + graphic, { headers })).json()).placements[0].pointId, pointId);
  const changes = await (await fetch(binding + '/changes', { headers })).json();
  assert.equal(changes.length, 1);
  assert.equal(changes[0].previousAddress, previous.address);
  assert.equal(changes[0].address, updated.address);
  assert.equal(changes[0].actor, 'admin');

  assert.equal((await fetch(url + '/api/simulator/' + updated.address, {
    method: 'PUT', headers, body: JSON.stringify({ value: 71 }),
  })).status, 204);
  let latest;
  for (let index = 0; index < 50; index++) {
    const response = await fetch(base + '/latest', { headers });
    latest = response.ok ? await response.json() : null;
    if (latest?.value === 71) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(latest?.value, 71);
  const retained = await (await fetch(base + '/history', { headers })).json();
  for (const sample of history) assert.ok(retained.some(item => item.sampledAt === sample.sampledAt && item.value === sample.value));
  const audit = await (await fetch(url + '/api/audit', { headers })).json();
  assert.ok(audit.some(item => item.operation === 'point.rebind' && item.target === pointId && item.outcome === '200'));
  assert.ok(audit.some(item => item.operation === 'point.rebind' && item.target === pointId
    && item.actor === 'control-viewer' && item.outcome === '403'));
  console.log('PASS: point-management / rebind authorization, conflicts, retained samples and graphic references');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'point-binding',
  order: 120,
  run: async ({ url, administrator }) => {
    await verifyPointBinding(url, administrator);
  },
};
