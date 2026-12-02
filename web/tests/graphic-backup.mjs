import assert from 'node:assert/strict';

export async function verifyGraphicBackup(url, administrator, viewer) {
  const page = url + '/api/graphics/demo-fan';
  const endpoint = page + '/backup';
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const read = async () => (await (await fetch(page, { headers })).json());
  assert.equal((await fetch(endpoint)).status, 401);
  assert.equal((await fetch(endpoint, { headers: { Cookie: viewer } })).status, 403);
  const archive = await fetch(endpoint, { headers });
  assert.equal(archive.status, 200);
  assert.match(archive.headers.get('content-disposition'), /scada-graphics-demo-fan.json/);
  const backup = await archive.json();
  assert.equal(backup.version, 1);
  const original = await read();
  const edit = await fetch(page, {
    method: 'PUT', headers, body: JSON.stringify({
      title: 'Edited after export', version: original.version, placements: [],
    }),
  });
  assert.equal(edit.status, 200);
  const edited = await read();
  const restore = (body, version, cookie = headers) => fetch(endpoint + '?expectedVersion=' + version, {
    method: 'PUT', headers: cookie, body: JSON.stringify(body),
  });
  assert.equal((await restore(backup, edited.version, { ...headers, Cookie: viewer })).status, 403);
  assert.equal((await restore({ ...backup, version: 2 }, edited.version)).status, 400);
  assert.equal((await restore({ ...backup, page: { ...backup.page, title: 'Tampered' } }, edited.version)).status, 400);
  assert.equal((await restore(backup, original.version)).status, 409);
  assert.deepEqual(await read(), edited);
  assert.equal((await restore(backup, edited.version)).status, 200);
  const saved = await read();
  assert.equal(saved.title, original.title);
  assert.deepEqual(saved.placements, original.placements);
  const image = await fetch(url + saved.backgroundPath, { headers });
  assert.equal(Buffer.from(await image.arrayBuffer()).toString('base64'), backup.page.background.base64);
  console.log('PASS: project-backup / graphic version, integrity, authorization and restoration');
}
