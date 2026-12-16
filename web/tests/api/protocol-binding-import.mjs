import assert from 'node:assert/strict';

export async function verifyProtocolBindingImport(url, headers, pointId, protocol, before, after) {
  const upload = (operation, rows) => {
    const form = new FormData();
    form.set('file', new Blob(['pointId,expectedAddress,address\n' + rows.join('\n')]), 'bindings.csv');
    return fetch(url + '/api/points/binding-import/' + operation + '?protocol=' + protocol, {
      method: 'POST', headers, body: form,
    });
  };
  const history = async () => (await (await fetch(url + '/api/points/' + pointId + '/binding/changes', { headers })).json());
  const original = await history();
  const row = [pointId, before, after].join(',');
  const preview = await upload('preview', [row]);
  assert.equal(preview.status, 200);
  assert.equal((await preview.json()).valid, true);
  assert.deepEqual(await history(), original);
  const invalid = await upload('publish', [row, row]);
  assert.equal(invalid.status, 409);
  assert.deepEqual(await history(), original);
  const published = await upload('publish', [row]);
  assert.equal(published.status, 200);
  assert.equal((await published.json()).published, true);
  assert.equal((await history())[0].address, after);
  assert.equal((await upload('publish', [row])).status, 409);
}
