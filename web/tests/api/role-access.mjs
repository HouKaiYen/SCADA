import assert from 'node:assert/strict';

export async function verifyRoleAccess(url, administrator) {
  const admin = { Cookie: administrator, 'Content-Type': 'application/json' };
  const request = (path, headers = admin, method = 'GET', body) =>
    fetch(url + path, { headers, method, body: body && JSON.stringify(body) });
  const roles = '/api/auth/roles';
  const role = roles + '/graphic-test';
  const page = '/api/graphics/demo-fan';
  const grant = { resourceType: 'graphic-page', resourceId: 'demo-fan', action: 'view' };
  const update = (grants, headers = admin) => request(role, headers, 'PUT', { name: 'Graphics test', grants });
  const builtIn = await (await request(roles)).json();
  assert.deepEqual(builtIn.filter(item => item.isBuiltIn).map(item => item.id), ['administrator', 'engineer', 'operator', 'viewer']);
  assert.equal((await request('/api/auth/accounts/admin/role', admin, 'PUT', { roleId: 'viewer' })).status, 409);
  assert.equal((await update([grant])).status, 200);
  assert.equal((await request('/api/auth/accounts', admin, 'POST', {
    username: 'graphics-user', password: 'GraphicViewer2026!', role: 'viewer',
  })).status, 201);
  const login = await request('/api/auth/login', { 'Content-Type': 'application/json' }, 'POST', {
    username: 'graphics-user', password: 'GraphicViewer2026!',
  });
  assert.equal(login.status, 204);
  const viewer = { ...admin, Cookie: login.headers.get('set-cookie').split(';')[0] };
  assert.equal((await request(page, viewer)).status, 403);
  assert.equal((await update([], viewer)).status, 403);
  assert.equal((await request('/api/auth/accounts/graphics-user/role', admin, 'PUT', { roleId: 'graphic-test' })).status, 200);
  const capabilities = async () => (await request('/api/auth/capabilities', viewer)).json();
  assert.equal((await capabilities()).roleId, 'graphic-test');
  assert.equal((await capabilities()).grants.length, 1);
  const pages = await (await request('/api/graphics', viewer)).json();
  assert.deepEqual(pages.map(item => item.slug), ['demo-fan']);
  for (const path of [page, page + '/samples', page + '/background']) {
    assert.equal((await request(path, viewer)).status, 200);
  }
  assert.equal((await request('/api/graphics/energy-fixture', viewer)).status, 403);
  assert.equal((await update([])).status, 200);
  assert.deepEqual((await capabilities()).grants, []);
  for (const path of [page, page + '/samples', page + '/background']) {
    assert.equal((await request(path, viewer)).status, 403);
  }
  console.log('PASS: role-permissions / page isolation, active session revocation, and last administrator');
}
