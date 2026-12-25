import assert from 'node:assert/strict';

const json = (cookie) => ({
  Cookie: cookie,
  'Content-Type': 'application/json',
});

async function login(url, username, password) {
  const response = await fetch(url + '/api/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(response.status, 204);
  return response.headers.get('set-cookie').split(';')[0];
}

/** 設備編輯登記：取得、他人被擋、伺服器強制、釋放、接手權限。需先有設備（equipment-points 驗收已建立）。 */
export async function verifyEquipmentLocks(url, administrator) {
  const engineer = await login(url, 'site-engineer', 'SiteEngineer2026!');
  const operator = await login(url, 'site-operator', 'SiteOperator2026!');
  const send = (method, path, cookie, client, body) =>
    fetch(url + path, {
      method,
      headers: { ...json(cookie), 'X-Client-Id': client },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const site = await (
    await fetch(url + '/api/site/configuration', {
      headers: { Cookie: administrator },
    })
  ).json();
  const hvac = site.subsystems.find(
    (entry) => entry.id === 'hvac' && entry.enabled && entry.pageIds.length > 0,
  );
  assert.ok(hvac, '需要已配置頁面的空調子系統（equipment-points 驗收先準備）');
  const created = await send(
    'POST',
    '/api/equipment',
    administrator,
    'tab-admin',
    {
      id: crypto.randomUUID(),
      name: '編輯鎖測試設備',
      subsystemId: 'hvac',
      pageId: hvac.pageIds[0],
    },
  );
  assert.equal(created.status, 201);
  const item = await created.json();
  const lock = `/api/equipment/${item.id}/lock`;
  const edit = {
    revision: item.revision,
    name: item.name,
    subsystemId: item.subsystemId,
    pageId: item.pageId,
  };

  const claimed = await send('PUT', lock, engineer, 'tab-engineer');
  assert.equal(claimed.status, 200);
  assert.equal((await claimed.json()).user, 'site-engineer');

  const blocked = await send('PUT', lock, administrator, 'tab-admin');
  assert.equal(blocked.status, 409);
  const problem = await blocked.json();
  assert.equal(problem.code, 'lockedByOther');
  assert.equal(problem.users.user, 'site-engineer');
  assert.equal(
    (await send('PUT', lock, engineer, 'tab-other')).status,
    409,
    '同帳號的另一個分頁視為他人',
  );
  assert.equal(
    (await send('PUT', lock, engineer, 'tab-engineer')).status,
    200,
    '持有者續期',
  );

  const locks = await (
    await fetch(url + '/api/equipment/locks', {
      headers: { Cookie: administrator },
    })
  ).json();
  assert.deepEqual(
    locks
      .filter((entry) => entry.equipmentId === item.id)
      .map((entry) => entry.user),
    ['site-engineer'],
  );

  const refused = await send(
    'PUT',
    '/api/equipment/' + item.id,
    administrator,
    'tab-admin',
    edit,
  );
  assert.equal(refused.status, 409);
  assert.equal((await refused.json()).code, 'lockedByOther');
  assert.equal(
    (
      await send(
        'DELETE',
        '/api/equipment/' + item.id,
        administrator,
        'tab-admin',
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await send(
        'PUT',
        `/api/equipment/${item.id}/points`,
        administrator,
        'tab-admin',
        { revision: item.revision, runPointId: null, cardRows: [], points: [] },
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await send(
        'PUT',
        '/api/equipment/' + item.id,
        engineer,
        'tab-engineer',
        edit,
      )
    ).status,
    200,
    '持有者仍受修訂號保護但可寫入',
  );

  const stale = await send(
    'PUT',
    '/api/equipment/' + item.id,
    engineer,
    'tab-engineer',
    edit,
  );
  assert.equal(stale.status, 409, '持有者帶過期修訂號仍被擋下');
  assert.equal((await stale.json()).code, 'revisionConflict');

  // 工程人員是全權角色，能接手；「可編輯但無接手權」的角色待點位與設備設定動作可單獨授權（add-scada-role-permissions 1.4）後補測
  assert.equal(
    (await send('PUT', lock, operator, 'tab-operator', { takeover: true }))
      .status,
    403,
  );
  const taken = await send(
    'PUT',
    lock,
    administrator,
    'tab-admin',
    { takeover: true },
  );
  assert.equal(taken.status, 200);
  assert.ok(
    [404, 405].includes(
      (await send('POST', lock + '/takeover', administrator, 'tab-admin'))
        .status,
    ),
    '舊接手路徑已移除',
  );
  assert.equal((await taken.json()).user, 'admin');
  assert.equal(
    (await send('PUT', lock, engineer, 'tab-engineer')).status,
    409,
    '被接手者不能續期',
  );

  assert.equal(
    (await send('DELETE', lock, engineer, 'tab-engineer')).status,
    204,
    '非持有者釋放不變更',
  );
  assert.equal((await send('PUT', lock, engineer, 'tab-engineer')).status, 409);
  assert.equal(
    (await send('DELETE', lock, administrator, 'tab-admin')).status,
    204,
  );
  assert.equal(
    (await send('PUT', lock, engineer, 'tab-engineer')).status,
    200,
    '釋放後他人可取得',
  );
  assert.equal(
    (await send('DELETE', lock, engineer, 'tab-engineer')).status,
    204,
  );

  assert.equal(
    (
      await send(
        'DELETE',
        '/api/equipment/' + item.id,
        administrator,
        'tab-admin',
      )
    ).status,
    204,
  );
  assert.equal((await fetch(url + '/api/equipment/locks')).status, 401);
  console.log(
    'PASS: equipment-edit-locks / claim, block, server enforcement, takeover permission and release',
  );
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'equipment-locks',
  needs: ['site-configuration'],
  order: 230,
  run: async ({ url, administrator }) => {
    await verifyEquipmentLocks(url, administrator);
  },
};
