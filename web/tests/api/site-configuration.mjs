import assert from 'node:assert/strict';
import { crc32, deflateSync } from 'node:zlib';

const subsystemIds = [
  'hvac',
  'power',
  'energy',
  'lighting',
  'intercom',
  'ventilation',
  'water',
  'safety',
  'fire',
  'parking',
  'elevator',
  'surveillance',
  'access',
];

export async function verifySiteConfiguration(url, administrator, client) {
  const path = url + '/api/site/configuration';
  const json = (cookie) => ({
    Cookie: cookie,
    'Content-Type': 'application/json',
  });
  const read = async (cookie) => {
    const response = await fetch(path, { headers: { Cookie: cookie } });
    assert.equal(response.status, 200);
    return response.json();
  };
  const save = (cookie, body) =>
    fetch(path, {
      method: 'PUT',
      headers: json(cookie),
      body: JSON.stringify(body),
    });
  const login = async (username, password, role) => {
    assert.equal(
      (
        await fetch(url + '/api/accounts', {
          method: 'POST',
          headers: json(administrator),
          body: JSON.stringify({ username, password, role }),
        })
      ).status,
      201,
    );
    const response = await fetch(url + '/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    assert.equal(response.status, 204);
    return response.headers.get('set-cookie').split(';')[0];
  };

  assert.equal((await fetch(path)).status, 401);
  const initial = await read(administrator);
  assert.equal(initial.revision, 0);
  assert.deepEqual(initial.pages, []);
  assert.deepEqual(
    initial.subsystems,
    subsystemIds.map((id) => ({ id, enabled: false, pageIds: [] })),
  );

  const [b1, f1, f2] = [
    crypto.randomUUID(),
    crypto.randomUUID(),
    crypto.randomUUID(),
  ];
  const configuration = {
    revision: 0,
    pages: [
      { id: b1, name: 'B1' },
      { id: f1, name: ' 1F ' },
      { id: f2, name: '冰水系統圖' },
    ],
    subsystems: [
      { id: 'parking', enabled: true, pageIds: [b1] },
      { id: 'hvac', enabled: true, pageIds: [f1, f2] },
      { id: 'lighting', enabled: false, pageIds: [f1] },
    ],
  };
  const saved = await save(administrator, configuration);
  assert.equal(saved.status, 200);
  const expected = {
    revision: 1,
    name: null,
    plans: [],
    pages: [
      { id: b1, name: 'B1' },
      { id: f1, name: '1F' },
      { id: f2, name: '冰水系統圖' },
    ].map((page) => ({ ...page, planId: null, kind: 'plan' })),
    subsystems: [
      ...['parking', 'hvac', 'lighting'],
      ...subsystemIds.filter(
        (id) => !['parking', 'hvac', 'lighting'].includes(id),
      ),
    ].map((id) => ({
      id,
      enabled: id === 'parking' || id === 'hvac',
      pageIds:
        id === 'parking'
          ? [b1]
          : id === 'hvac'
            ? [f1, f2]
            : id === 'lighting'
              ? [f1]
              : [],
    })),
  };
  assert.deepEqual(await saved.json(), expected);
  const engineer = await login(
    'site-engineer',
    'SiteEngineer2026!',
    'engineer',
  );
  assert.deepEqual(await read(engineer), expected, '另一工作階段讀到新設定');
  console.log(
    'PASS: site-floor-config / blank initial configuration and save visible to another session',
  );

  const operator = await login(
    'site-operator',
    'SiteOperator2026!',
    'operator',
  );
  assert.equal(
    (await save(operator, { ...configuration, revision: 1 })).status,
    403,
  );
  assert.deepEqual(await read(administrator), expected, '操作員修改後資料不變');

  const next = {
    revision: 1,
    pages: expected.pages,
    subsystems: configuration.subsystems,
  };
  const rejected = async (body, error) => {
    const response = await save(administrator, body);
    assert.equal(response.status, 400, JSON.stringify(error));
    assert.ok(
      response.headers
        .get('content-type')
        .startsWith('application/problem+json'),
    );
    const payload = await response.json();
    assert.ok(
      payload.details.some((item) =>
        Object.entries(error).every(
          ([key, value]) => JSON.stringify(item[key]) === JSON.stringify(value),
        ),
      ),
      JSON.stringify(payload),
    );
    return payload.errors;
  };
  await rejected(
    {
      ...next,
      pages: [...next.pages, { id: crypto.randomUUID(), name: '  ' }],
    },
    { code: 'blank' },
  );
  const duplicates = await rejected(
    {
      ...next,
      pages: [
        ...next.pages,
        { id: crypto.randomUUID(), name: 'A' },
        { id: crypto.randomUUID(), name: 'B' },
        { id: crypto.randomUUID(), name: ' b1' },
      ],
    },
    { code: 'duplicate' },
  );
  assert.deepEqual(
    duplicates,
    { 'pages[0].name': ['頁面名稱重複'], 'pages[5].name': ['頁面名稱重複'] },
    '名稱重複時兩筆都標示，欄位路徑含陣列索引',
  );
  await rejected(
    {
      ...next,
      subsystems: [
        ...next.subsystems,
        { id: 'spaceship', enabled: true, pageIds: [b1] },
      ],
    },
    { target: 'subsystem', id: 'spaceship', code: 'unknownSubsystem' },
  );
  await rejected(
    {
      ...next,
      subsystems: [
        { id: 'parking', enabled: true, pageIds: [crypto.randomUUID()] },
      ],
    },
    { target: 'subsystem', id: 'parking', code: 'unknownPage' },
  );
  await rejected(
    {
      ...next,
      subsystems: [
        ...next.subsystems,
        { id: 'water', enabled: true, pageIds: [] },
      ],
    },
    { target: 'subsystem', id: 'water', code: 'noPages' },
  );
  const removedInUse = await rejected(
    { ...next, pages: next.pages.filter((page) => page.id !== f1) },
    { target: 'page', id: f1, code: 'inUse', subsystems: ['hvac', 'lighting'] },
  );
  assert.deepEqual(removedInUse['subsystems[1].pageIds'], [
    '頁面「1F」已從清單刪除，但子系統「空調」仍配置此頁面',
  ]);
  assert.deepEqual(await read(administrator), expected, '驗證錯誤後資料不變');

  const renamed = {
    revision: 1,
    pages: [
      { id: f1, name: 'B1' },
      { id: b1, name: '1F' },
    ],
    subsystems: [{ id: 'parking', enabled: true, pageIds: [b1, f1] }],
  };
  const swapped = await save(administrator, renamed);
  assert.equal(swapped.status, 200, '頁面互換名稱並刪除已取消配置的頁面');
  const swappedBody = await swapped.json();
  assert.equal(swappedBody.revision, 2);
  assert.deepEqual(
    swappedBody.pages,
    renamed.pages.map((page) => ({ ...page, planId: null, kind: 'plan' })),
  );
  const stale = await save(administrator, renamed);
  assert.equal(stale.status, 409, '舊 revision');
  assert.ok(
    stale.headers.get('content-type').startsWith('application/problem+json'),
  );
  const staleBody = await stale.json();
  assert.equal(staleBody.code, 'revisionConflict');
  assert.equal(staleBody.detail, '資料已被其他人更新，請重新讀取後再修改。');
  assert.equal((await read(administrator)).revision, 2);
  console.log(
    'PASS: site-floor-config / operator 403, validation 400 and stale revision 409 keep data',
  );

  // 平面圖與子系統順序（add-site-floor-config 3.4）
  const png = makePng(40, 20);
  const jpeg = makeJpeg(30, 60);
  const upload = (cookie, bytes, type, name) => {
    const form = new FormData();
    form.append('file', new Blob([bytes], { type }), name);
    return fetch(url + '/api/site/plans', {
      method: 'POST',
      headers: cookie ? { Cookie: cookie } : {},
      body: form,
    });
  };
  const plan = (cookie, id) =>
    fetch(url + '/api/site/plans/' + id, {
      headers: cookie ? { Cookie: cookie } : {},
    });

  assert.equal((await upload('', png, 'image/png', 'floor.png')).status, 401);
  assert.equal(
    (await upload(operator, png, 'image/png', 'floor.png')).status,
    403,
    '操作員上傳',
  );
  const pngUpload = await upload(administrator, png, 'image/png', 'floor.png');
  assert.equal(pngUpload.status, 201);
  const pngPlan = await pngUpload.json();
  assert.deepEqual(pngPlan, {
    id: pngPlan.id,
    name: 'floor.png',
    width: 40,
    height: 20,
  });
  const jpegUpload = await upload(
    administrator,
    jpeg,
    'image/jpeg',
    'floor.jpg',
  );
  assert.equal(jpegUpload.status, 201);
  const jpegPlan = await jpegUpload.json();
  assert.deepEqual(jpegPlan, {
    id: jpegPlan.id,
    name: 'floor.jpg',
    width: 30,
    height: 60,
  });

  const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n');
  for (const [bytes, type, name, why] of [
    [pdf, 'application/pdf', 'plan.pdf', 'PDF'],
    [pdf, 'image/png', 'plan.png', '內容是 PDF 卻偽裝成 PNG'],
    [png.subarray(0, 12), 'image/png', 'broken.png', '檔案不完整無法解碼'],
    [
      Buffer.concat([png, Buffer.alloc(20 * 1024 * 1024)]),
      'image/png',
      'huge.png',
      '超過 20 MB',
    ],
  ]) {
    const response = await upload(administrator, bytes, type, name);
    assert.equal(response.status, 400, why);
    assert.ok(
      response.headers
        .get('content-type')
        .startsWith('application/problem+json'),
      why,
    );
  }

  assert.equal((await plan('', pngPlan.id)).status, 401, '未登入取圖');
  for (const cookie of [administrator, operator]) {
    const image = await plan(cookie, pngPlan.id);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  }
  assert.equal((await plan(administrator, crypto.randomUUID())).status, 404);

  const shared = {
    revision: 2,
    pages: [
      { id: f1, name: 'B1', planId: pngPlan.id },
      { id: b1, name: '1F', planId: pngPlan.id },
    ],
    subsystems: [
      { id: 'water', enabled: false, pageIds: [] },
      { id: 'parking', enabled: true, pageIds: [b1, f1] },
      { id: 'energy', enabled: true, pageIds: [] },
    ],
  };
  const unknownPlan = await save(administrator, {
    ...shared,
    pages: [
      { ...shared.pages[0], planId: crypto.randomUUID() },
      shared.pages[1],
    ],
  });
  assert.equal(unknownPlan.status, 400, '平面圖不存在');
  assert.ok(
    (await unknownPlan.json()).details.some(
      (item) => item.target === 'page' && item.code === 'unknownPlan',
    ),
  );
  const withPlans = await save(administrator, shared);
  assert.equal(withPlans.status, 200);
  const withPlansBody = await withPlans.json();
  const asPlan = (list) => list.map((page) => ({ ...page, kind: 'plan' }));
  assert.deepEqual(
    withPlansBody.pages,
    asPlan(shared.pages),
    '兩個頁面共用同一張圖',
  );
  assert.deepEqual(
    withPlansBody.plans,
    [{ id: pngPlan.id, name: 'floor.png', width: 40, height: 20 }],
    '只列出頁面使用中的圖，附名稱與尺寸',
  );
  assert.deepEqual(
    withPlansBody.subsystems.slice(0, 3).map((item) => item.id),
    ['water', 'parking', 'energy'],
    '順序依儲存順序',
  );
  assert.equal(
    withPlansBody.subsystems[2].enabled,
    true,
    '能源管理沒有頁面也可啟用',
  );
  assert.deepEqual(
    withPlansBody.subsystems.slice(3).map((item) => item.id),
    subsystemIds.filter((id) => !['water', 'parking', 'energy'].includes(id)),
    '未列出的子系統接在後面',
  );
  assert.deepEqual(
    await read(engineer),
    withPlansBody,
    '另一工作階段讀到同樣的順序與圖面',
  );

  // 移除一個頁面的圖面，另一頁仍使用同一張圖
  const removed = await save(administrator, {
    ...shared,
    revision: 3,
    pages: [{ ...shared.pages[0], planId: null }, shared.pages[1]],
  });
  assert.equal(removed.status, 200);
  assert.deepEqual(
    (await removed.json()).pages,
    asPlan([{ ...shared.pages[0], planId: null }, shared.pages[1]]),
  );
  assert.equal(
    (await plan(administrator, pngPlan.id)).status,
    200,
    '仍有頁面使用的圖不被清除',
  );

  // 儲存時清除沒有頁面使用且上傳超過一天的圖檔；剛上傳、尚未儲存的圖保留
  assert.equal(
    (await plan(administrator, jpegPlan.id)).status,
    200,
    '剛上傳的圖不被清除',
  );
  await client.query(
    "UPDATE scada_site_plans SET created_at = now() - interval '2 days'",
  );
  assert.equal(
    (
      await save(administrator, {
        ...shared,
        revision: 4,
        pages: [{ ...shared.pages[0], planId: null }, shared.pages[1]],
      })
    ).status,
    200,
  );
  assert.equal(
    (await plan(administrator, jpegPlan.id)).status,
    404,
    '超過一天且無人使用的圖被清除',
  );
  assert.equal(
    (await plan(administrator, pngPlan.id)).status,
    200,
    '使用中的舊圖保留',
  );
  console.log(
    'PASS: site-floor-config / plans upload validation, sharing, subsystem order and cleanup',
  );

  const audit = await (
    await fetch(url + '/api/audit?limit=200', {
      headers: { Cookie: administrator },
    })
  ).json();
  for (const outcome of ['200', '400', '403', '409']) {
    assert.ok(
      audit.some(
        (event) =>
          event.operation === 'site.configuration.save' &&
          event.outcome === outcome,
      ),
      'audit ' + outcome,
    );
  }
  console.log(
    'PASS: site-floor-config / audit records accepted and rejected saves',
  );
  // 點位總表（add-point-board-pages 2.2）
  const before = await read(administrator);
  const board = { id: crypto.randomUUID(), name: '消防總表', kind: 'board' };
  const withBoard = {
    pages: [...before.pages, board],
    subsystems: before.subsystems.map((item) =>
      item.id === 'fire'
        ? { id: 'fire', enabled: true, pageIds: [board.id] }
        : item,
    ),
  };
  const put = async (pages, cookie = administrator) =>
    save(cookie, {
      revision: (await read(administrator)).revision,
      pages,
      subsystems: withBoard.subsystems,
    });
  assert.equal((await put(withBoard.pages, operator)).status, 403);
  const added = await put(withBoard.pages);
  assert.equal(added.status, 200, await added.clone().text());
  const stored = [...before.pages, { ...board, planId: null }];
  assert.deepEqual((await added.json()).pages, stored);
  assert.deepEqual((await read(operator)).pages, stored);
  const revision = (await read(administrator)).revision;
  const refused = (pages, code) =>
    rejected(
      { revision, pages, subsystems: withBoard.subsystems },
      { target: 'page', code },
    );
  await refused(
    [...before.pages, { ...board, planId: pngPlan.id }],
    'boardPlan',
  );
  await refused([...before.pages, { ...board, kind: 'plan' }], 'kindChanged');
  await refused(
    [...before.pages, { id: board.id, name: board.name }],
    'kindChanged',
  );
  await refused(
    [
      { ...before.pages[0], planId: null, kind: 'board' },
      ...before.pages.slice(1),
      board,
    ],
    'kindChanged',
  );
  await refused(
    [
      ...withBoard.pages,
      { id: crypto.randomUUID(), name: '其他', kind: 'map' },
    ],
    'invalidKind',
  );
  // 點位總表可作為設備的所在頁面；仍在使用時不能從子系統移除
  const equipment = await fetch(url + '/api/equipment', {
    method: 'POST',
    headers: json(administrator),
    body: JSON.stringify({
      id: crypto.randomUUID(),
      name: '總表上的設備',
      subsystemId: 'fire',
      pageId: board.id,
    }),
  });
  assert.equal(equipment.status, 201);
  assert.equal(
    (
      await save(administrator, {
        revision,
        pages: before.pages,
        subsystems: before.subsystems,
      })
    ).status,
    409,
  );
  const deleted = await fetch(
    url + '/api/equipment/' + (await equipment.json()).id,
    {
      method: 'DELETE',
      headers: json(administrator),
    },
  );
  assert.equal(deleted.status, 204);
  assert.equal(
    (
      await save(administrator, {
        revision,
        pages: before.pages,
        subsystems: before.subsystems,
      })
    ).status,
    200,
  );
  console.log(
    'PASS: point-board / board pages have no plan, keep their kind and can hold equipment',
  );
  return { pages: { b1, f1 } };
}

export function makePng(width, height) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3)]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk(
      'IDAT',
      deflateSync(Buffer.concat(Array.from({ length: height }, () => row))),
    ),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function makeJpeg(width, height) {
  const frame = Buffer.alloc(19);
  frame.writeUInt16BE(17, 0);
  frame[2] = 8;
  frame.writeUInt16BE(height, 3);
  frame.writeUInt16BE(width, 5);
  frame[7] = 3;
  frame.set([1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1], 8);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xc0]),
    frame,
    Buffer.from([0xff, 0xd9]),
  ]);
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'site-configuration',
  order: 200,
  run: async ({ url, administrator, client }) => {
    await verifySiteConfiguration(url, administrator, client);
  },
};
