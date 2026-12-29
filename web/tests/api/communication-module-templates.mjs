import assert from 'node:assert/strict';

async function run({ url, client, administrator }) {
  const base = '/api/communication-module-templates';
  const id = crypto.randomUUID();
  const other = crypto.randomUUID();
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const send = (method, suffix = '', body) => fetch(url + base + suffix, {
    method, headers, body: JSON.stringify(body),
  });
  const input = {
    revision: 0, name: 'BDD 通訊模組', protocol: 'bacnet', roundPauseMs: 125,
    addresses: [{ area: 'analogInput', offset: 7, note: '出水溫度' }],
  };
  try {
    assert.equal((await fetch(url + base)).status, 401);
    const created = await send('PUT', '/' + id, input);
    assert.equal(created.status, 200, await created.clone().text());
    const saved = await created.json();
    assert.equal(saved.revision, 1);
    assert.deepEqual(saved.addresses, input.addresses);
    const listed = await send('GET');
    assert.equal(listed.status, 200);
    assert.deepEqual((await listed.json()).find((item) => item.id === id), saved);
    assert.equal((await send('PUT', '/' + other, input)).status, 409);
    assert.equal((await send('PUT', '/' + other, { ...input, addresses: [{ area: 'coil', offset: 0, note: '' }] })).status, 400);
    assert.equal((await send('PUT', '/' + id, { ...input, revision: 1, name: 'BDD 通訊模組修改' })).status, 200);
    assert.equal((await send('PUT', '/' + id, { ...input, revision: 1 })).status, 409);
    assert.equal((await send('DELETE', '/' + id + '?revision=1')).status, 409);
    assert.equal((await send('DELETE', '/' + id + '?revision=2')).status, 204);
    const { rows } = await client.query(
      'SELECT operation FROM scada_audit_events WHERE target = $1 AND status_code < 300 ORDER BY occurred_at', [id],
    );
    assert.deepEqual([...new Set(rows.map((row) => row.operation))], [
      'communication-module-template.save', 'communication-module-template.delete',
    ]);
  } finally {
    await client.query('DELETE FROM scada_communication_module_templates WHERE id = ANY($1)', [[id, other]]);
  }
}

export const scenario = { name: 'communication-module-templates', order: 381, run };
