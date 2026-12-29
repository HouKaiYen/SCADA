import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

async function login(url, username, password) {
  const response = await fetch(url + '/api/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(response.status, 204);
  return response.headers.get('set-cookie').split(';')[0];
}

/** 圖控頁面編輯登記：取得、他人被擋、版面寫入的伺服器強制、接手與釋放。帳號由 site-configuration 驗收建立。 */
export async function verifyGraphicsEditLocks(url, administrator, database) {
  const engineer = await login(url, 'site-engineer', 'SiteEngineer2026!');
  const operator = await login(url, 'site-operator', 'SiteOperator2026!');
  const send = (method, path, cookie, client, body) =>
    fetch(url + path, {
      method,
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Client-Id': client },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const subsystem = 'surveillance';
  const [plan, other, board] = [randomUUID(), randomUUID(), randomUUID()];
  const created = await database.query(
    'INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0) ON CONFLICT (id) DO NOTHING', [subsystem]);
  const energy = await database.query(
    "INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ('energy', true, 0) ON CONFLICT (id) DO NOTHING");
  for (const [page, kind] of [[plan, 'plan'], [other, 'plan'], [board, 'board']]) {
    await database.query('INSERT INTO scada_site_pages (id, name, sort_order, kind) VALUES ($1, $2, 0, $3)',
      [page, 'lock-' + page.slice(0, 8), kind]);
    await database.query('INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', [subsystem, page]);
  }
  const base = `/api/subsystem-graphics/${subsystem}`;
  const layout = (page) => `${base}/pages/${page}`;
  const lock = (page) => `${layout(page)}/lock`;
  const blockedBy = async (response, user) => {
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.deepEqual([body.code, body.users.user], ['lockedByOther', user]);
  };
  const camera = randomUUID();
  const equipment = randomUUID();
  const cameraBody = (revision, name) => ({
    revision, pageId: plan, name, x: 50, y: 40, bearing: 90, fieldOfView: 70,
    source: { url: null, username: null, password: null },
  });
  try {
    // 取得、他人被擋；同帳號另一個分頁也視為他人；其他頁面與設備登記互不影響
    assert.equal((await send('PUT', lock(plan), engineer, 'tab-1')).status, 200);
    await blockedBy(await send('PUT', lock(plan), administrator, 'tab-2'), 'site-engineer');
    await blockedBy(await send('PUT', lock(plan), engineer, 'tab-9'), 'site-engineer');
    assert.equal((await send('PUT', lock(other), administrator, 'tab-2')).status, 200);
    const list = await (await send('GET', '/api/subsystem-graphics/locks', administrator, 'tab-2')).json();
    const mine = list.find((item) => item.pageId === plan);
    assert.deepEqual([mine.subsystemId, mine.user, mine.client], [subsystem, 'site-engineer', 'tab-1']);
    assert.ok(!(await (await send('GET', '/api/equipment/locks', administrator, 'tab-2')).json())
      .some((item) => item.equipmentId === undefined || item.pageId !== undefined));

    // 監控端照常檢視；頁面被登記時，他人仍可編輯設備
    assert.equal((await send('GET', layout(plan), administrator, 'tab-2')).status, 200);
    const item = { id: equipment, name: '圖控鎖測試設備', subsystemId: 'energy' };
    assert.equal((await send('POST', '/api/equipment', administrator, 'tab-2', item)).status, 201);
    assert.equal((await send('PUT', `/api/equipment/${equipment}/lock`, administrator, 'tab-2')).status, 200);
    assert.equal((await send('PUT', lock(plan), engineer, 'tab-1')).status, 200, '設備登記不影響圖控登記');

    // 伺服器端強制：版面（含燈具）與攝影機的寫入都擋下，內容不變
    const layoutBody = { version: 0, positions: [], lights: [] };
    await blockedBy(await send('PUT', layout(plan), administrator, 'tab-2', layoutBody), 'site-engineer');
    await blockedBy(await send('PUT', `/api/cameras/${camera}`, administrator, 'tab-2', cameraBody(0, '大廳')), 'site-engineer');
    assert.equal((await (await send('GET', layout(plan), administrator, 'tab-2')).json()).version, 0);

    // 子系統的標記設定不受頁面登記影響
    const settings = await (await send('GET', `${base}/settings`, administrator, 'tab-2')).json();
    assert.equal((await send('PUT', `${base}/settings`, administrator, 'tab-2',
      { revision: settings.revision, markerSize: settings.markerSize, showLabels: settings.showLabels })).status, 200);

    // 持有者寫入成功；他人刪除攝影機被擋
    assert.equal((await send('PUT', layout(plan), engineer, 'tab-1', layoutBody)).status, 200);
    const saved = await send('PUT', `/api/cameras/${camera}`, engineer, 'tab-1', cameraBody(0, '大廳'));
    assert.equal(saved.status, 200);
    const { revision } = await saved.json();
    await blockedBy(await send('DELETE', `/api/cameras/${camera}?revision=${revision}`, administrator, 'tab-2'), 'site-engineer');

    // 點位總表：無人持有時寫入成功並登記寫入者，之後他人被擋
    assert.equal((await send('PUT', `${layout(board)}/board`, engineer, 'tab-1', { version: 0, sections: [] })).status, 200);
    await blockedBy(await send('PUT', `${layout(board)}/board`, administrator, 'tab-2', { version: 1, sections: [] }), 'site-engineer');

    // 沒有權限者不能取得或接手
    assert.equal((await send('PUT', lock(plan), operator, 'tab-3')).status, 403);
    assert.equal((await send('PUT', lock(plan), operator, 'tab-3', { takeover: true })).status, 403);

    // 非持有者釋放不動作；接手後原持有者被擋
    assert.equal((await send('DELETE', lock(plan), administrator, 'tab-2')).status, 204);
    await blockedBy(await send('PUT', lock(plan), administrator, 'tab-2'), 'site-engineer');
    assert.equal((await send('PUT', lock(plan), administrator, 'tab-2', { takeover: true })).status, 200);
    assert.equal((await send('PUT', lock(plan), engineer, 'tab-1')).status, 409);
    assert.equal((await send('PUT', layout(plan), engineer, 'tab-1', { ...layoutBody, version: 1 })).status, 409);

    // 持有者釋放後他人可刪除攝影機
    assert.equal((await send('DELETE', lock(plan), administrator, 'tab-2')).status, 204);
    assert.equal((await send('DELETE', `/api/cameras/${camera}?revision=${revision}`, engineer, 'tab-1')).status, 204);

    const { rows: [audit] } = await database.query(
      'SELECT count(*)::int AS count FROM scada_audit_events WHERE operation = \'graphics.lock.takeover\'');
    assert.ok(audit.count > 0);
    assert.equal((await fetch(url + '/api/subsystem-graphics/locks')).status, 401);
  } finally {
    await send('DELETE', `/api/equipment/${equipment}`, administrator, 'tab-2');
    for (const [page, client] of [[plan, 'tab-1'], [other, 'tab-2'], [board, 'tab-1']]) {
      await send('DELETE', lock(page), client === 'tab-1' ? engineer : administrator, client);
    }
    await database.query('DELETE FROM scada_cameras WHERE page_id = $1', [plan]);
    await database.query('DELETE FROM scada_site_subsystem_pages WHERE page_id = ANY($1::uuid[])', [[plan, other, board]]);
    await database.query('DELETE FROM scada_site_pages WHERE id = ANY($1::uuid[])', [[plan, other, board]]);
    if (energy.rowCount === 1) await database.query("DELETE FROM scada_site_subsystems WHERE id = 'energy'");
    if (created.rowCount === 1) await database.query('DELETE FROM scada_site_subsystems WHERE id = $1', [subsystem]);
  }
  console.log('PASS: graphics-edit-locks / claim, block, server enforcement on layout, board and cameras, takeover and release');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'graphics-edit-locks',
  needs: ['site-configuration'],
  order: 232,
  run: async ({ url, administrator, client }) => {
    await verifyGraphicsEditLocks(url, administrator, client);
  },
};
