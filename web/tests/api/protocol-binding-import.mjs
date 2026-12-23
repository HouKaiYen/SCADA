import assert from 'node:assert/strict';

export async function verifyProtocolBindingImport(url, headers, pointId, protocol, before, after) {
  const create = rows => {
    const form = new FormData();
    form.set('file', new Blob(['pointId,expectedAddress,address\n' + rows.join('\n')]), 'bindings.csv');
    return fetch(url + '/api/point-binding-imports?protocol=' + protocol, { method: 'POST', headers, body: form });
  };
  const apply = id => fetch(url + '/api/point-binding-imports/' + id, {
    method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'applied' }),
  });
  const history = async () => (await (await fetch(url + '/api/points/' + pointId + '/binding/changes', { headers })).json());
  const original = await history();
  const row = [pointId, before, after].join(',');
  const preview = await create([row]);
  assert.equal(preview.status, 201);
  const created = await preview.json();
  assert.equal(created.status, 'preview');
  assert.equal(created.valid, true);
  assert.equal(preview.headers.get('location'), '/api/point-binding-imports/' + created.id);
  assert.deepEqual(await history(), original);
  const invalid = await (await create([row, row])).json();
  assert.equal((await apply(invalid.id)).status, 409);
  assert.deepEqual(await history(), original);
  const published = await apply(created.id);
  assert.equal(published.status, 200);
  const result = await published.json();
  assert.equal(result.published, true);
  assert.equal(result.status, 'applied');
  assert.equal((await history())[0].address, after);
  assert.equal((await apply(created.id)).status, 409);
  const stale = await (await create([row])).json();
  assert.equal((await apply(stale.id)).status, 409);
}
