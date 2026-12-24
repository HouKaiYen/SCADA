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

  const endpointBundle = url + '/api/graphics/backup/bundle';
  const secondUrl = url + '/api/graphics/z-backup-fixture';
  const put = (path, body) => fetch(path, { method: 'PUT', headers, body: JSON.stringify(body) });
  const get = async path => (await (await fetch(path, { headers })).json());
  assert.equal((await put(secondUrl, {
    title: 'Second backup page', image: backup.page.background, placements: original.placements,
  })).status, 200);
  assert.equal((await fetch(endpointBundle, { headers: { Cookie: viewer } })).status, 403);
  const bundle = await get(endpointBundle);
  assert.equal(bundle.version, 1);
  assert.ok(bundle.pages.length >= 2);
  assert.equal((await put(page, { title: 'Edited first', version: saved.version, placements: [] })).status, 200);
  assert.equal((await put(secondUrl, { title: 'Edited second', version: 1, placements: [] })).status, 200);
  const firstEdited = await read();
  const secondEdited = await get(secondUrl);
  const expectedVersions = Object.fromEntries(bundle.pages.map(entry => [entry.backup.page.slug, entry.revision]));
  expectedVersions['demo-fan'] = firstEdited.version;
  const upload = () => put(endpointBundle, { bundle, expectedVersions });
  assert.equal((await upload()).status, 409);
  assert.deepEqual(await read(), firstEdited);
  assert.deepEqual(await get(secondUrl), secondEdited);
  expectedVersions['z-backup-fixture'] = secondEdited.version;
  assert.equal((await put(endpointBundle, { bundle: { ...bundle, pages: bundle.pages.slice().reverse() }, expectedVersions })).status, 400);
  const restored = await upload();
  assert.equal(restored.status, 200);
  assert.equal((await restored.json()).restored, bundle.pages.length);
  assert.deepEqual((await read()).placements, original.placements);
  assert.equal((await get(secondUrl)).title, 'Second backup page');
  console.log('PASS: project-backup / graphic version, integrity, authorization and restoration');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'graphic-backup',
  order: 110,
  run: async ({ url, administrator, camera, shared }) => {
    await verifyGraphicBackup(url, administrator, shared.cameraViewer);
  },
};
