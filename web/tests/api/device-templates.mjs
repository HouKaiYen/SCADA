import assert from 'node:assert/strict';

// OpenSpec improve-module-setup / 自製設定檔保存在系統：讀寫、重名、同時修改、權限、操作紀錄、專案存檔不影響。
async function run({ client, url, administrator }) {
  const send = (method, path, body, cookie = administrator) => fetch(url + path, {
    method,
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const base = '/api/device-templates';
  const list = async () => {
    const response = await send('GET', base);
    assert.equal(response.status, 200);
    return response.json();
  };
  const point = (name, address, extra = {}) => ({ name, area: 'holdingRegister', address, unit: '', ...extra });
  const template = (name, extra = {}) => ({
    revision: 0, name, protocol: 'modbus', subsystemId: 'energy', meterKind: 'electric', loops: 3, loopStride: 100,
    registerBlock: 32, coilBlock: 512,
    points: [point('功率', 4, { unit: 'kW', meterItem: 'power', decimals: 1 }),
      point('電量', 0, { format: 'uint32', unit: 'kWh', meterItem: 'energy', lowWordFirst: true, swapBytes: true }),
      point('故障', 9, { settings })],
    ...extra,
  });
  const settings = { decode: { mode: 'registerBit', bit: 3, invert: true }, onText: '故障', alarm: { enabled: true, level: 1 } };
  const id = crypto.randomUUID();
  const other = crypto.randomUUID();
  const created = [];

  const credentials = { username: 'template-operator', password: 'TemplateOperator2026!', role: 'operator' };
  assert.equal((await send('POST', '/api/accounts', credentials)).status, 201);
  const login = await fetch(url + '/api/sessions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: credentials.username, password: credentials.password }),
  });
  assert.equal(login.status, 204);
  const operator = login.headers.get('set-cookie').split(';')[0];

  try {
    const saved = await send('PUT', `${base}/${id}`, template('情境三迴路電表'));
    assert.equal(saved.status, 200, await saved.clone().text());
    const view = await saved.json();
    created.push(id);
    assert.equal(view.revision, 1);
    assert.deepEqual((await list()).find((item) => item.id === id), view);
    assert.deepEqual(view.points.map((item) => [item.name, item.address, item.format, item.lowWordFirst, item.swapBytes, item.decimals]),
      [['功率', 4, null, false, false, 1], ['電量', 0, 'uint32', true, true, null], ['故障', 9, null, false, false, null]],
      '點位維持填寫的順序');
    assert.deepEqual(view.points.map((item) => item.settings), [null, null, settings], '其他設定原樣保存');
    console.log('PASS: device-templates / 儲存後可讀回，點位順序不變');

    const taken = await send('PUT', `${base}/${other}`, template('情境三迴路電表'));
    assert.equal(taken.status, 409);
    assert.equal((await taken.json()).code, 'nameTaken');
    const invalid = await send('PUT', `${base}/${other}`, template('', { loops: 0, points: [] }));
    assert.equal(invalid.status, 400);
    assert.deepEqual(Object.keys((await invalid.json()).errors).sort(), ['loops', 'name', 'points']);
    console.log('PASS: device-templates / 重名與不合規的內容不儲存，並列出原因');

    const changed = await send('PUT', `${base}/${id}`, template('情境四迴路電表', { revision: 1, loops: 4, points: [point('電量', 0)] }));
    assert.equal(changed.status, 200, await changed.clone().text());
    assert.deepEqual([(await changed.json()).points.length, (await list()).find((item) => item.id === id).loops], [1, 4]);
    const stale = await send('PUT', `${base}/${id}`, template('情境三迴路電表', { revision: 1 }));
    assert.equal(stale.status, 409);
    assert.equal((await stale.json()).code, 'revisionConflict');
    console.log('PASS: device-templates / 兩人同時修改時後者不儲存');

    assert.equal((await send('GET', base, undefined, operator)).status, 403);
    assert.equal((await send('PUT', `${base}/${other}`, template('操作員的設定檔'), operator)).status, 403);
    assert.equal((await send('DELETE', `${base}/${id}?revision=2`, undefined, operator)).status, 403);
    assert.equal((await fetch(url + base)).status, 401);
    console.log('PASS: device-templates / 只有工程人員可讀寫');

    // 存檔後才新增的設定檔，還原後仍在
    const version = await send('POST', '/api/config/versions', { name: '設定檔情境' });
    assert.equal(version.status, 201, await version.clone().text());
    const versionId = (await version.json()).id;
    assert.equal((await send('PUT', `${base}/${other}`, template('存檔後新增的電表'))).status, 200);
    created.push(other);
    const restored = await send('POST', '/api/config/restorations', { versionId });
    assert.ok(restored.ok, `${restored.status} ${await restored.clone().text()}`);
    assert.ok((await list()).some((item) => item.id === other), '還原專案存檔不改變自製設定檔');
    await send('DELETE', `/api/config/versions/${versionId}`);
    console.log('PASS: device-templates / 還原專案存檔不影響自製設定檔');

    assert.equal((await send('DELETE', `${base}/${id}?revision=1`)).status, 409);
    assert.equal((await send('DELETE', `${base}/${id}?revision=2`)).status, 204);
    assert.equal((await send('DELETE', `${base}/${id}?revision=2`)).status, 404);
    const { rows: [{ left }] } = await client.query(
      'SELECT count(*)::int AS left FROM scada_device_template_points WHERE template_id = $1', [id]);
    assert.equal(left, 0);
    const { rows } = await client.query(
      `SELECT operation FROM scada_audit_events WHERE target = $1 AND status_code < 300 ORDER BY occurred_at`, [id]);
    assert.deepEqual([...new Set(rows.map((row) => row.operation))], ['device-template.save', 'device-template.delete']);
    console.log('PASS: device-templates / 刪除連同點位，操作留下紀錄');
  } finally {
    await client.query('DELETE FROM scada_device_templates WHERE id = ANY($1)', [created]);
    await client.query('DELETE FROM scada_accounts WHERE username = $1', [credentials.username]);
  }
}

export const scenario = { name: 'device-templates', order: 379, run };
