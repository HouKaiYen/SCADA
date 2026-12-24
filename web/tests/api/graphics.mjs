import assert from 'node:assert/strict';

export async function verifyGraphics(client, url, administrator) {
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const slug = 'demo-fan';
  const path = '/api/graphics/' + slug;
  const { rows: [point] } = await client.query(`
    SELECT point.id, binding.address FROM scada_points point
    JOIN scada_point_bindings binding ON binding.point_id = point.id
    WHERE point.name = 'Simulated measurement' LIMIT 1
  `);
  const image = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jKjoAAAAASUVORK5CYII=';
  const input = { title: '送風機', version: null, image: { mediaType: 'image/png', base64: image },
    placements: [{ pointId: point.id, x: 0.25, y: 0.75 }] };
  const save = (payload, auth = headers) => fetch(url + path, {
    method: 'PUT', headers: auth, body: JSON.stringify(payload),
  });
  assert.equal((await fetch(url + path)).status, 401);
  assert.equal((await save(input, { 'Content-Type': 'application/json' })).status, 401);
  assert.equal((await save({ ...input, placements: [{ ...input.placements[0], x: -1 }] })).status, 400);
  assert.equal((await save(input)).status, 200);

  const page = await (await fetch(url + path, { headers })).json();
  assert.equal(page.title, '送風機');
  assert.deepEqual(page.placements, input.placements);
  const background = await fetch(url + page.backgroundPath, { headers });
  assert.equal(background.status, 200);
  assert.equal(background.headers.get('content-type'), 'image/png');
  assert.equal(Buffer.from(await background.arrayBuffer()).toString('base64'), image);
  assert.equal((await fetch(url + page.backgroundPath)).status, 401);
  const samples = await (await fetch(url + path + '/samples', { headers })).json();
  assert.equal(samples[0].pointId, point.id);
  assert.equal(samples[0].value, 30);
  assert.equal(samples[0].quality, 'good');
  assert.equal((await fetch(url + '/api/simulator/' + point.address, {
    method: 'PUT', headers, body: JSON.stringify({ value: 34 }),
  })).status, 204);
  let changed = false;
  for (let attempt = 0; attempt < 70; attempt++) {
    const latest = await (await fetch(url + path + '/samples', { headers })).json();
    if (latest[0].value === 34 && latest[0].quality === 'good') {
      changed = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(changed, true);

  const updated = { ...input, version: page.version, image: null, placements: [{ pointId: point.id, x: 0.8, y: 0.2 }] };
  assert.equal((await save(updated)).status, 200);
  assert.equal((await save(updated)).status, 409);
  assert.deepEqual((await (await fetch(url + path, { headers })).json()).placements, updated.placements);
  assert.equal((await fetch(url + '/graphics/' + slug)).status, 200);
  console.log('PASS: graphics-and-video / background, point position and latest sample survive reopening');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'graphics',
  order: 100,
  run: async ({ url, administrator, client }) => {
    await verifyGraphics(client, url, administrator);
  },
};
