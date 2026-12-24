import assert from 'node:assert/strict';
import { roleBody } from './role-fixtures.mjs';

const id = {
  sensor: 'a7b00000-0000-4000-8000-000000000001',
  lamp: 'a7b00000-0000-4000-8000-000000000002',
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// 規格 automation-rules「規則發布與啟用」、automation-rule-editor「試算」「連動開關」「連動權限」。
async function verifyAutomationRules(client, url, administrator) {
  const send = (method, path, body, cookie = administrator) => fetch(url + path, {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const read = async (path, cookie) => {
    const response = await send('GET', path, undefined, cookie);
    assert.equal(response.status, 200, path + ' ' + await response.clone().text());
    return response.json();
  };
  const ok = async (response, status = 200) => {
    assert.equal(response.status, status, await response.clone().text());
    return response.json();
  };
  const set = async value =>
    assert.equal((await send('PUT', '/api/simulator/automation-rules-sensor', { value })).status, 204);
  async function until(check, message) {
    // 完整套件中採集一輪可能需要數秒
    for (let attempt = 0; attempt < 300; attempt++) {
      if (await check()) return;
      await sleep(100);
    }
    assert.fail(message);
  }

  const { rows: [device] } = await client.query(`
    INSERT INTO scada_devices(category_code, name, protocol)
    VALUES ('lighting', 'Automation rules fixture', 'simulation') RETURNING id`);
  for (const [name, pointId] of Object.entries(id)) {
    await client.query('INSERT INTO scada_points(id, device_id, name, enabled) VALUES ($1, $2, $3, true)',
      [pointId, device.id, name]);
    await client.query('INSERT INTO scada_point_bindings(point_id, address) VALUES ($1, $2)',
      [pointId, 'automation-rules-' + name]);
  }
  const equipment = crypto.randomUUID();
  await client.query(
    "INSERT INTO scada_equipment (id, name, subsystem_id, revision) VALUES ($1, '走廊燈', 'lighting', 0)", [equipment]);
  await client.query(
    "INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit) VALUES ($1, $2, 0, '', '', '')",
    [id.lamp, equipment]);
  const sampled = value => until(async () => (await client.query(
    'SELECT value FROM scada_point_samples WHERE point_id = $1 ORDER BY sampled_at DESC LIMIT 1', [id.sensor]))
    .rows[0]?.value === value, '沒有取樣 ' + value);
  await set(0);
  await sampled(0);

  const rule = crypto.randomUUID();
  const path = '/api/control/interlocks/' + rule;
  const node = (name, config) => ({ id: name, config, x: 0, y: 0 });
  const nodes = [
    node('p', { kind: 'point', pointId: id.sensor.toUpperCase() }),
    node('on', { kind: 'compare', op: 'eq', value: 1 }),
    node('lamp', { kind: 'action', pointId: id.lamp, arming: false, onTrue: 1, onFalse: 0 }),
  ];
  const definition = { name: 'BDD 走廊燈', nodes, edges: [{ from: 'p', to: 'on' }, { from: 'on', to: 'lamp' }] };
  const commands = async () => (await client.query(
    'SELECT "Value" AS value FROM scada_equipment_control_audit WHERE "Actor" = $1 AND "TargetKind" <> \'rule\' ORDER BY "AcceptedAt"', [rule]))
    .rows.map(row => row.value);
  const listed = async cookie => (await read('/api/control/interlocks', cookie)).find(item => item.id === rule);

  // 未接上的節點可存草稿，不可發布，並指出節點
  const incomplete = { ...definition, nodes: [...nodes, node('and', { kind: 'and' })], edges: [{ from: 'p', to: 'on' }] };
  assert.equal((await send('PUT', path + '/draft', { revision: 0, definition }, '')).status, 401);
  assert.equal((await ok(await send('PUT', path + '/draft', { revision: 0, definition: incomplete }))).revision, 1);
  assert.equal((await send('PUT', path + '/draft', { revision: 0, definition })).status, 409);
  assert.equal((await send('PATCH', path + '?revision=1', { enabled: true })).status, 400, '未發布不可啟用');
  // 只存草稿的引用也列出
  const references = await read(`/api/points/${id.sensor}/references`);
  assert.ok(JSON.stringify(references).includes(rule), JSON.stringify(references));
  const refused = await ok(await send('POST', path + '/revisions?revision=1'), 400);
  assert.ok(refused.details.some(item => item.nodeId === 'and' && item.text === '輸入未接上'));
  assert.ok(refused.details.some(item => item.nodeId === 'lamp' && item.text === '輸入未接上'));
  assert.ok(refused.errors['nodes.lamp']);
  console.log('PASS: automation-rules / unconnected nodes block publishing and are identified');

  // 試算：未儲存的內容、指定輸入值，不儲存也不送控制
  const preview = input => send('POST', path + '/evaluation-previews', input);
  const trial = await ok(await preview({ definition, points: { [id.sensor.toUpperCase()]: 1 } }));
  assert.equal(trial.results.on, true);
  assert.deepEqual(trial.dispatches.map(item => [item.nodeId, item.value, item.onTrue]), [['lamp', 1, true]]);
  const current = await ok(await preview({ definition }));
  assert.deepEqual([current.results.on, current.dispatches], [false, []], '未指定時沿用目前讀值');
  assert.equal((await listed()).revision, 1);
  assert.deepEqual(await commands(), []);
  console.log('PASS: automation-rules / trial evaluation stores nothing and sends no control');

  assert.equal((await ok(await send('PUT', path + '/draft', { revision: 1, definition }))).revision, 2);
  const published = await ok(await send('POST', path + '/revisions?revision=2'), 201);
  assert.deepEqual([published.revision, published.enabled, published.hasUnpublishedChanges], [3, false, false]);
  assert.equal(published.published.nodes[0].config.pointId, id.sensor, '點位識別碼統一寫法');
  assert.equal((await ok(await send('PATCH', path + '?revision=3', { enabled: true }))).revision, 4);
  await until(async () => (await listed()).state?.results?.on === false, '清單沒有即時狀態');
  await set(1);
  await until(async () => (await commands()).length === 1, '沒有開燈');
  await set(0);
  await until(async () => (await commands()).length === 2, '解除時沒有關燈');
  assert.deepEqual(await commands(), [1, 0]);
  assert.ok((await listed()).lastTriggeredAt);
  // 編輯草稿不影響執行中的版本
  const renamed = await ok(await send('PUT', path + '/draft', { revision: 4, definition: { ...definition, name: 'BDD 改名' } }));
  assert.deepEqual([renamed.name, renamed.hasUnpublishedChanges, renamed.enabled], ['BDD 走廊燈', true, true]);
  console.log('PASS: automation-rules / publish, enable, live state and release action');

  // 總開關：暫停時不執行，恢復後不補做
  const toggleAll = (paused, cookie) => send('PATCH', '/api/control/interlock-switch', { paused }, cookie);
  assert.equal((await ok(await toggleAll(true))).paused, true);
  await sleep(1100);
  await set(1);
  await sampled(1);
  await sleep(1100);
  assert.deepEqual(await commands(), [1, 0]);
  assert.equal((await read('/api/control/interlock-switch')).paused, true);
  await ok(await toggleAll(false));
  await until(async () => (await listed()).state?.results?.on === true, '恢復後沒有重新判斷');
  await sleep(1100);
  assert.deepEqual(await commands(), [1, 0], '恢復後不補做');
  console.log('PASS: automation-rules / the master switch pauses all rules without replay');

  // 權限：只有查看權可看已發布內容與狀態；開關需「開關連動」
  const account = { username: 'automation-viewer', password: 'AutomationViewer2026!' };
  const role = switches => send('PUT', '/api/roles/automation-role',
    roleBody('Automation role', { subsystems: [{ id: 'lighting', actions: ['view'] }], switches }));
  assert.equal((await role([])).status, 200);
  assert.equal((await send('POST', '/api/accounts', { ...account, role: 'viewer' })).status, 201);
  assert.equal((await send('PUT', '/api/accounts/' + account.username + '/role', { roleId: 'automation-role' })).status, 200);
  // 登入每分鐘有次數限制，前面情境的登入可能仍在同一時段內
  let session;
  for (let attempt = 0; attempt < 40; attempt++) {
    session = await send('POST', '/api/sessions', account, '');
    if (session.status !== 429) break;
    await sleep(2000);
  }
  assert.equal(session.status, 204);
  const viewer = session.headers.get('set-cookie').split(';')[0];
  const seen = await listed(viewer);
  assert.deepEqual([seen.draft, seen.published.name, seen.hasUnpublishedChanges], [null, 'BDD 走廊燈', false]);
  for (const [method, target, body] of [
    ['PUT', path + '/draft', { revision: 5, definition }],
    ['POST', path + '/revisions?revision=5'],
    ['POST', path + '/evaluation-previews', { definition }],
    ['PATCH', path + '?revision=5', { enabled: false }],
    ['PATCH', '/api/control/interlock-switch', { paused: true }],
    ['DELETE', path + '?revision=5'],
  ]) {
    assert.equal((await send(method, target, body, viewer)).status, 403, method + ' ' + target);
  }
  assert.equal((await role(['automationSwitch'])).status, 200);
  assert.equal((await ok(await send('PATCH', path + '?revision=5', { enabled: false }, viewer))).revision, 6);
  console.log('PASS: automation-rules / viewing and switching follow the role, editing is for engineers');

  assert.equal((await send('DELETE', path + '?revision=6')).status, 204);
  assert.equal((await send('GET', path)).status, 404);
  console.log('PASS: automation-rules / delete');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'automation-rules',
  order: 376,
  settings: { [`EquipmentControl__Points__${id.lamp}__Writable`]: 'true' },
  run: async ({ client, url, administrator }) => verifyAutomationRules(client, url, administrator),
};
