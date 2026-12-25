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

// 規格 operation-log「紀錄頁的設定變更類」：對象顯示目前名稱（設備為子系統／頁面／設備），已刪除則顯示「已刪除」與識別碼前 8 碼。
async function auditTargetName(send, operation, target) {
  const response = await send(
    'GET',
    '/api/audit?limit=200&' + new URLSearchParams({ operation }),
  );
  assert.equal(response.status, 200);
  const row = (await response.json()).find((event) => event.target === target);
  assert.ok(row, operation + ' 要有對象 ' + target);
  assert.equal(row.target, target, '原始識別碼維持不變');
  return row.targetName;
}

async function prepareSite(url, administrator) {
  const path = url + '/api/site/configuration';
  const current = await (
    await fetch(path, { headers: { Cookie: administrator } })
  ).json();
  const [f5, f6] = [crypto.randomUUID(), crypto.randomUUID()];
  const subsystems = current.subsystems.filter(
    (item) => item.enabled || item.pageIds.length > 0,
  );
  const saved = await fetch(path, {
    method: 'PUT',
    headers: json(administrator),
    body: JSON.stringify({
      revision: current.revision,
      pages: [...current.pages, { id: f5, name: '5F' }, { id: f6, name: '6F' }],
      subsystems: [
        ...subsystems.filter(
          (item) => !['hvac', 'ventilation', 'lighting'].includes(item.id),
        ),
        { id: 'hvac', enabled: true, pageIds: [f5, f6] },
        { id: 'ventilation', enabled: true, pageIds: [f5] },
        { id: 'lighting', enabled: false, pageIds: [f6] },
      ],
    }),
  });
  assert.equal(saved.status, 200);
  return { f5, f6 };
}

export async function verifyEquipmentPoints(client, url, administrator) {
  const { f5, f6 } = await prepareSite(url, administrator);
  const operator = await login(url, 'site-operator', 'SiteOperator2026!');
  const send = (method, path, body, cookie = administrator) =>
    fetch(url + path, {
      method,
      headers: json(cookie),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const errorCodes = async (response) => {
    assert.equal(response.status, 400);
    assert.ok(
      response.headers
        .get('content-type')
        .startsWith('application/problem+json'),
    );
    return (await response.json()).details.map((error) => error.code);
  };

  assert.equal((await fetch(url + '/api/equipment')).status, 401);
  const ahu = crypto.randomUUID();
  const created = await send('POST', '/api/equipment', {
    id: ahu,
    name: '空調箱 AHU-02',
    subsystemId: 'hvac',
    pageId: f5,
  });
  assert.equal(created.status, 201);
  assert.deepEqual(await created.json(), {
    id: ahu,
    name: '空調箱 AHU-02',
    subsystemId: 'hvac',
    pageId: f5,
    icon: null,
    showBesidePlan: false,
    revision: 0,
    pointCount: 0,
    placements: [],
  });
  assert.deepEqual(
    await errorCodes(
      await send('POST', '/api/equipment', {
        name: 'EF-01',
        subsystemId: 'ventilation',
        pageId: f6,
      }),
    ),
    ['pageNotConfigured'],
  );
  assert.deepEqual(
    await errorCodes(
      await send('POST', '/api/equipment', {
        name: 'L-01',
        subsystemId: 'lighting',
        pageId: f6,
      }),
    ),
    ['subsystemDisabled'],
  );
  assert.deepEqual(
    await errorCodes(
      await send('POST', '/api/equipment', {
        name: '  ',
        subsystemId: 'hvac',
        pageId: f5,
      }),
    ),
    ['blank'],
  );
  assert.deepEqual(
    await errorCodes(
      await send('POST', '/api/equipment', {
        name: '空調箱 ahu-02 ',
        subsystemId: 'hvac',
        pageId: f5,
      }),
    ),
    ['duplicate'],
  );
  assert.equal(
    (
      await send(
        'POST',
        '/api/equipment',
        { name: 'X', subsystemId: 'hvac', pageId: f5 },
        operator,
      )
    ).status,
    403,
  );

  const list = async (query) =>
    (
      await (
        await fetch(url + '/api/equipment' + query, {
          headers: { Cookie: operator },
        })
      ).json()
    ).map((item) => item.id);
  assert.deepEqual(await list('?subsystem=hvac&page=' + f5), [ahu]);
  assert.deepEqual(await list('?page=' + f6), []);
  assert.deepEqual(await list('?subsystem=ventilation'), []);

  const edit = {
    revision: 0,
    name: '空調箱 AHU-01',
    subsystemId: 'hvac',
    pageId: f6,
    icon: 'fan',
    showBesidePlan: true,
  };
  const renamed = await send('PUT', '/api/equipment/' + ahu, edit);
  assert.equal(renamed.status, 200);
  assert.deepEqual(await renamed.json(), {
    id: ahu,
    ...edit,
    revision: 1,
    pointCount: 0,
    placements: [],
  });
  assert.equal((await send('PUT', '/api/equipment/' + ahu, edit)).status, 409);
  assert.equal(
    (
      await send(
        'PUT',
        '/api/equipment/' + ahu,
        { ...edit, revision: 1 },
        operator,
      )
    ).status,
    403,
  );
  assert.equal(
    await auditTargetName(send, 'equipment.update', ahu),
    '空調 / 6F / 空調箱 AHU-01',
  );

  const spare = crypto.randomUUID();
  assert.equal(
    (
      await send('POST', '/api/equipment', {
        id: spare,
        name: '暫存',
        subsystemId: 'ventilation',
        pageId: f5,
      })
    ).status,
    201,
  );
  assert.equal((await send('DELETE', '/api/equipment/' + spare)).status, 204);
  assert.equal((await send('DELETE', '/api/equipment/' + spare)).status, 404);
  assert.equal(
    await auditTargetName(send, 'equipment.delete', spare),
    '已刪除（' + spare.slice(0, 8) + '）',
  );
  // 能源管理以卡片顯示，設備（電表）不指定頁面；同一子系統內名稱仍不可重複
  const meter = crypto.randomUUID();
  const energy = await send('POST', '/api/equipment', {
    id: meter,
    name: 'B1 電表',
    subsystemId: 'energy',
  });
  assert.equal(energy.status, 201);
  assert.equal((await energy.json()).pageId, null);
  assert.deepEqual(
    await errorCodes(
      await send('POST', '/api/equipment', {
        name: 'b1 電表',
        subsystemId: 'energy',
      }),
    ),
    ['duplicate'],
  );
  assert.deepEqual(
    await errorCodes(
      await send('POST', '/api/equipment', {
        name: '其他',
        subsystemId: 'energy',
        pageId: f5,
      }),
    ),
    ['pageNotConfigured'],
  );
  assert.deepEqual(
    await errorCodes(
      await send('POST', '/api/equipment', { name: 'x', subsystemId: 'hvac' }),
    ),
    ['pageNotConfigured'],
  );
  const meterEdit = await send('PUT', '/api/equipment/' + meter, {
    revision: 0,
    name: 'B1 總電表',
    subsystemId: 'energy',
    showBesidePlan: false,
  });
  assert.equal(meterEdit.status, 200);
  assert.equal((await meterEdit.json()).pageId, null);
  assert.deepEqual(await list('?subsystem=energy'), [meter]);
  assert.equal((await send('DELETE', '/api/equipment/' + meter)).status, 204);
  console.log(
    'PASS: equipment-points / equipment create, filter, edit, conflict, permission and delete',
  );
  await verifyPointPublishing(client, send, errorCodes, operator, ahu, f5);
  await verifyAdvancedDecoding(client, send, errorCodes, f5);
  await verifyPointAlarms(client, url, send, errorCodes, f5);
  await verifyAlarmEventSnapshots(client, url, send, f5, f6);
  await verifyPlacements(client, send, operator);
  return { ahu, pages: { f5, f6 } };
}

async function createModules(client) {
  const {
    rows: [link],
  } = await client.query(`
    INSERT INTO scada_modbus_connections (id, transport, host, port)
    VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', 9) RETURNING id`);
  const module = async (name, unit, addresses) => {
    const {
      rows: [device],
    } = await client.query(
      `
      WITH device AS (
        INSERT INTO scada_devices (category_code, name, protocol) VALUES ('ventilation', $1, 'modbus') RETURNING id
      ), settings AS (
        INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id) SELECT id, $2, 'tcp', $3 FROM device
      ) SELECT id FROM device`,
      [name, link.id, unit],
    );
    const result = {};
    for (const [key, area, address] of addresses) {
      const {
        rows: [point],
      } = await client.query(
        `
        WITH point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
        INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, $3, $4 FROM point RETURNING point_id`,
        [device.id, name + ' ' + key, area, address],
      );
      result[key] = point.point_id;
    }
    return result;
  };
  const a = await module('IO-B1A', 1, [
    ['coil0', 'coil', 0],
    ['coil1', 'coil', 1],
    ['coil2', 'coil', 2],
    ['hr0', 'holdingRegister', 0],
    ['hr5', 'holdingRegister', 5],
    ['hr10', 'holdingRegister', 10],
    ['hr11', 'holdingRegister', 11],
    ['hr19', 'holdingRegister', 19],
  ]);
  const b = await module('IO-B1B', 2, [['coil0', 'coil', 0]]);
  return { a, b };
}

async function verifyPointPublishing(
  client,
  send,
  errorCodes,
  operator,
  ahu,
  f5,
) {
  const { a, b } = await createModules(client);
  const enabled = async (ids) =>
    Object.fromEntries(
      (
        await client.query(
          'SELECT id, enabled FROM scada_points WHERE id = ANY($1)',
          [ids],
        )
      ).rows.map((row) => [row.id, row.enabled]),
    );
  const path = '/api/equipment/' + ahu + '/points';
  const initial = await send('GET', path);
  assert.equal(initial.status, 200);
  assert.deepEqual(await initial.json(), {
    equipmentId: ahu,
    revision: 1,
    runPointId: null,
    cardRows: [],
    lighting: null,
    points: [],
  });
  assert.equal((await send('GET', path, undefined, operator)).status, 403);

  const id = {
    run: crypto.randomUUID(),
    fault: crypto.randomUUID(),
    fire: crypto.randomUUID(),
    trouble: crypto.randomUUID(),
    temp: crypto.randomUUID(),
    start: crypto.randomUUID(),
  };
  const direct = (invert = false) => ({ mode: 'direct', invert });
  const points = [
    {
      id: id.run,
      name: '運轉',
      addressId: a.coil0,
      decode: direct(),
      offText: '停止',
      onText: '運轉',
    },
    {
      id: id.fault,
      name: '故障',
      addressId: b.coil0,
      decode: direct(true),
      offText: '正常',
      onText: '故障',
      alarm: { enabled: true, condition: 'on', text: '空調箱故障', level: 1 },
    },
    {
      id: id.fire,
      name: '火警',
      addressId: a.hr0,
      decode: { mode: 'registerBit', bit: 0 },
    },
    {
      id: id.trouble,
      name: '異常',
      addressId: a.hr0,
      decode: { mode: 'registerBit', bit: 1 },
    },
    {
      id: id.temp,
      name: '溫度',
      addressId: a.hr10,
      unit: '°C',
      decode: {
        mode: 'registers',
        format: 'float32',
        lowWordFirst: true,
        multiplierSourceId: a.hr19,
      },
      alarm: {
        enabled: true,
        condition: 'above',
        threshold: 28.5,
        text: '溫度過高',
        level: 3,
      },
    },
    {
      id: id.start,
      name: '啟停',
      addressId: a.coil1,
      decode: direct(),
      writable: true,
      feedbackPointId: id.run,
      offText: '停止',
      onText: '啟動',
    },
  ];
  const body = {
    revision: 1,
    runPointId: id.run,
    cardRows: [[id.temp], [id.run, id.fault]],
    points,
  };
  assert.equal((await send('PUT', path, body, operator)).status, 403);
  const published = await send('PUT', path, body);
  assert.equal(published.status, 200);
  assert.equal(
    await auditTargetName(send, 'equipment.points.publish', ahu),
    '空調 / 6F / 空調箱 AHU-01',
  );
  const saved = await published.json();
  assert.equal(saved.revision, 2);
  assert.equal(saved.runPointId, id.run);
  assert.deepEqual(saved.cardRows, body.cardRows);
  assert.deepEqual(
    saved.points.map((point) => point.id),
    points.map((point) => point.id),
  );
  const temp = saved.points.find((point) => point.id === id.temp);
  assert.deepEqual(temp.decode, {
    mode: 'registers',
    bit: null,
    format: 'float32',
    lowWordFirst: true,
    swapBytes: false,
    decimalPlaces: 0,
    decimalPlacesSourceId: null,
    multiplier: 1,
    multiplierSourceId: a.hr19,
    invert: false,
    bitCount: null,
    invalidRaw: null,
    multiplierIsPower: false,
    additionalAddressIds: null,
  });
  assert.deepEqual(temp.alarm, {
    enabled: true,
    condition: 'above',
    threshold: 28.5,
    text: '溫度過高',
    level: 3,
    armingSwitch: false,
  });
  assert.equal(
    saved.points.find((point) => point.id === id.start).feedbackPointId,
    id.run,
  );
  assert.equal(
    saved.points.find((point) => point.id === id.fault).decode.invert,
    true,
  );
  assert.deepEqual(
    await send('GET', path).then((response) => response.json()),
    saved,
  );
  assert.deepEqual(
    await enabled([
      a.coil0,
      a.coil1,
      a.coil2,
      a.hr0,
      a.hr5,
      a.hr10,
      a.hr11,
      a.hr19,
      b.coil0,
    ]),
    {
      [a.coil0]: true,
      [a.coil1]: true,
      [a.coil2]: false,
      [a.hr0]: true,
      [a.hr5]: false,
      [a.hr10]: true,
      [a.hr11]: true,
      [a.hr19]: true,
      [b.coil0]: true,
    },
  );
  const listed = await (
    await send('GET', '/api/equipment?subsystem=hvac')
  ).json();
  assert.equal(listed.find((item) => item.id === ahu).pointCount, 6);
  console.log(
    'PASS: equipment-points / publish cross-module points, register bits and multiplier source activation',
  );

  // 監控畫面快照：操作員可讀，內容含設備與點位讀值，但沒有通訊位址
  const page = listed.find((item) => item.id === ahu).pageId;
  const screen = '/api/screens/page:hvac:' + page + '/snapshot';
  assert.equal((await send('GET', screen, undefined, '')).status, 401);
  const snapshot = await (
    await send('GET', screen, undefined, operator)
  ).json();
  assert.equal(snapshot.screen, 'page:hvac:' + page);
  const monitored = snapshot.equipment.find((item) => item.id === ahu);
  assert.equal(monitored.runPointId, id.run);
  assert.deepEqual(monitored.cardRows, body.cardRows);
  assert.equal(
    monitored.showBesidePlan,
    true,
    '顯示在平面圖旁的設定送到監控畫面',
  );
  assert.deepEqual(
    monitored.points.map((point) => point.id),
    points.map((point) => point.id),
  );
  assert.ok(
    monitored.points.every(
      (point) =>
        point.addressId === null &&
        point.decode.multiplierSourceId === null &&
        point.decode.decimalPlacesSourceId === null,
    ),
  );
  assert.equal(
    monitored.points.find((point) => point.id === id.fault).decode.invert,
    true,
  );
  assert.deepEqual(
    snapshot.samples.map((item) => item.pointId).sort(),
    points.map((point) => point.id).sort(),
  );
  assert.ok(!JSON.stringify(snapshot).includes(a.coil0));
  // 頁面不屬於該子系統或不存在：看得到設定的工程人員得 404，沒有授權的操作員得 403
  assert.equal(
    (
      await send(
        'GET',
        '/api/screens/page:hvac:' + crypto.randomUUID() + '/snapshot',
      )
    ).status,
    404,
  );
  assert.equal(
    (await send('GET', '/api/screens/page:power:' + page + '/snapshot')).status,
    404,
  );
  assert.equal(
    (
      await send(
        'GET',
        '/api/screens/page:power:' + page + '/snapshot',
        undefined,
        operator,
      )
    ).status,
    403,
  );
  // 沒有模組認得的畫面
  assert.equal(
    (await send('GET', '/api/screens/energy:gas/snapshot')).status,
    404,
  );

  const next = { ...body, revision: 2 };
  const extra = (point) => ({
    ...next,
    points: [...points, { id: crypto.randomUUID(), name: '附加', ...point }],
  });
  const missing = extra({
    addressId: a.hr5,
    decode: { mode: 'registers', format: 'float32' },
  });
  const previewPath = '/api/equipment/' + ahu + '/point-previews';
  const beforePreview = await send('GET', path).then((response) =>
    response.json(),
  );
  const preview = await send('POST', previewPath, missing);
  assert.equal(preview.status, 200);
  const previewed = await preview.json();
  assert.deepEqual(
    previewed.details.map((error) => [error.code, error.detail]),
    [['missingRegister', { area: 'holdingRegister', address: 6 }]],
  );
  assert.deepEqual(previewed.errors, {
    'points[6].addressId': ['需要連續的暫存器，尚未建立 40007'],
  });
  assert.equal(previewed.diff.added.length, 1);
  assert.deepEqual(await errorCodes(await send('PUT', path, missing)), [
    'missingRegister',
  ]);
  const sameBit = extra({
    addressId: a.hr0,
    decode: { mode: 'registerBit', bit: 0 },
  });
  const conflicts = await (await send('POST', previewPath, sameBit)).json();
  assert.deepEqual(
    conflicts.details.map((error) => [error.code, error.detail.pointId]),
    [['conflict', id.fire]],
  );
  assert.deepEqual(conflicts.errors, {
    'points[6].addressId': ['位址已被「火警」使用'],
  });
  const saveConflict = await send('PUT', path, sameBit);
  assert.equal(saveConflict.status, 400);
  assert.deepEqual(
    (await saveConflict.json()).errors,
    conflicts.errors,
    '預覽與儲存回傳相同的錯誤清單',
  );
  assert.deepEqual(
    await send('GET', path).then((response) => response.json()),
    beforePreview,
    '預覽不改變已存內容',
  );
  // 舊路徑已移除
  assert.equal((await send('POST', path + '/preview', sameBit)).status, 404);

  const fan = crypto.randomUUID();
  assert.equal(
    (
      await send('POST', '/api/equipment', {
        id: fan,
        name: 'EF-01',
        subsystemId: 'ventilation',
        pageId: f5,
      })
    ).status,
    201,
  );
  const fanPath = '/api/equipment/' + fan + '/points';
  const taken = await send('PUT', fanPath, {
    revision: 0,
    runPointId: null,
    cardRows: [],
    points: [
      {
        id: crypto.randomUUID(),
        name: '運轉',
        addressId: a.coil0,
        decode: direct(),
      },
    ],
  });
  assert.equal(taken.status, 400);
  const takenBody = await taken.json();
  const [takenError] = takenBody.details;
  assert.deepEqual(
    [
      takenError.code,
      takenError.detail.equipmentName,
      takenError.detail.pointName,
    ],
    ['conflict', '空調箱 AHU-01', '運轉'],
  );
  assert.deepEqual(takenBody.errors, {
    'points[0].addressId': ['位址已被「空調箱 AHU-01」的「運轉」使用'],
  });
  assert.equal((await send('PUT', path, body)).status, 409, '舊修訂號');
  assert.equal(
    (await send('GET', path).then((response) => response.json())).revision,
    2,
  );
  console.log(
    'PASS: equipment-points / missing register, address conflicts and stale revision are rejected',
  );

  const withoutRun = {
    ...next,
    points: points.filter((point) => point.id !== id.run),
  };
  assert.ok(
    (await errorCodes(await send('PUT', path, withoutRun))).includes(
      'invalidFeedback',
    ),
  );
  const removed = await send('PUT', path, {
    ...next,
    cardRows: [[id.run, id.fault]],
    points: points.filter((point) => point.id !== id.temp),
  });
  assert.equal(removed.status, 200);
  assert.deepEqual(await enabled([a.hr10, a.hr11, a.hr19]), {
    [a.hr10]: false,
    [a.hr11]: false,
    [a.hr19]: false,
  });

  await client.query(
    `INSERT INTO scada_point_samples (point_id, sampled_at, value, quality)
    VALUES ($1, now() - interval '1 hour', 1, 'good')`,
    [id.run],
  );
  const rebound = points
    .filter((point) => point.id !== id.temp)
    .map((point) =>
      point.id === id.run ? { ...point, addressId: a.coil2 } : point,
    );
  const rebind = await send('PUT', path, {
    revision: 3,
    runPointId: id.run,
    cardRows: [[id.run, id.fault]],
    points: rebound,
  });
  assert.equal(rebind.status, 200);
  assert.equal(
    (await rebind.json()).points.find((point) => point.id === id.run).addressId,
    a.coil2,
  );
  const history = await client.query(
    'SELECT count(*)::int AS count FROM scada_point_samples WHERE point_id = $1',
    [id.run],
  );
  assert.ok(history.rows[0].count >= 1, '更換位址後歷史保留');
  assert.deepEqual(await enabled([a.coil0, a.coil2]), {
    [a.coil0]: false,
    [a.coil2]: true,
  });
  console.log(
    'PASS: equipment-points / removing points releases addresses, rebinding keeps point id and history',
  );

  assert.equal(
    (
      await send('PUT', fanPath, {
        revision: 0,
        runPointId: null,
        cardRows: [],
        points: [
          {
            id: crypto.randomUUID(),
            name: '運轉',
            addressId: a.coil0,
            decode: direct(),
          },
        ],
      })
    ).status,
    200,
  );
  assert.equal((await enabled([a.coil0]))[a.coil0], true);
  const site = await (await send('GET', '/api/site/configuration')).json();
  const withoutFanPage = await send('PUT', '/api/site/configuration', {
    revision: site.revision,
    pages: site.pages,
    subsystems: site.subsystems.map((item) =>
      item.id === 'ventilation'
        ? { ...item, enabled: false, pageIds: [] }
        : item,
    ),
  });
  assert.equal(withoutFanPage.status, 409, '停用仍有設備的子系統被拒絕');
  assert.deepEqual(
    (await withoutFanPage.json()).equipment.map((item) => [
      item.id,
      item.reason,
    ]),
    [[fan, 'subsystem']],
  );
  assert.equal((await send('DELETE', '/api/equipment/' + fan)).status, 204);
  assert.equal((await enabled([a.coil0]))[a.coil0], false);
  assert.equal((await send('DELETE', '/api/equipment/' + ahu)).status, 204);
  assert.match(
    await auditTargetName(send, 'equipment.points.publish', ahu),
    /^.+ \/ .+（已刪除）$/,
    '顯示操作當時的名稱',
  );
  const all = [...Object.values(a), ...Object.values(b)];
  assert.deepEqual(
    Object.values(await enabled(all)),
    all.map(() => false),
    '刪除設備後位址全部改回不啟用',
  );
  console.log(
    'PASS: equipment-points / deleting equipment releases its addresses',
  );
}

// 規格 point-board-placements：另外放置的平面圖頁讀寫、拒絕條件與隨頁面移除。
async function verifyPlacements(client, send, operator) {
  const json = async (response, status = 200) => {
    assert.equal(response.status, status, await response.clone().text());
    return response.json();
  };
  const site = () =>
    send('GET', '/api/site/configuration').then((response) => json(response));
  const saveSite = async (pages, subsystems) =>
    json(
      await send('PUT', '/api/site/configuration', {
        revision: (await site()).revision,
        pages,
        subsystems,
        removeLayouts: true,
      }),
    );
  const original = await site();
  const page = {
    home: crypto.randomUUID(),
    water: crypto.randomUUID(),
    board: crypto.randomUUID(),
    lighting: crypto.randomUUID(),
  };
  const linked = {
    hvac: [page.home, page.water, page.board],
    water: [page.water],
    lighting: [page.lighting],
  };
  const pages = [
    ...original.pages,
    { id: page.home, name: '放置所在頁' },
    { id: page.water, name: '放置另一頁' },
    { id: page.board, name: '放置總表', kind: 'board' },
    { id: page.lighting, name: '放置照明頁' },
  ];
  const subsystems = original.subsystems.map((item) =>
    linked[item.id]
      ? { id: item.id, enabled: true, pageIds: linked[item.id] }
      : item,
  );
  await saveSite(pages, subsystems);

  const {
    rows: [device],
  } = await client.query(`
    INSERT INTO scada_devices (category_code, name, protocol) VALUES ('hvac', 'IO-PLACE', 'modbus') RETURNING id`);
  const {
    rows: [link],
  } = await client.query(`
    INSERT INTO scada_modbus_connections (id, transport, host, port)
    VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', 11) RETURNING id`);
  await client.query(
    `INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id)
    VALUES ($1, $2, 'tcp', 4)`,
    [device.id, link.id],
  );
  const coil = [];
  for (const number of [0, 1]) {
    const {
      rows: [point],
    } = await client.query(
      `
      WITH point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
      INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, 'coil', $3 FROM point RETURNING point_id`,
      [device.id, 'PLACE ' + number, number],
    );
    coil.push(point.point_id);
  }

  const equipment = crypto.randomUUID();
  const panel = crypto.randomUUID();
  for (const [id, name, pageId] of [
    [equipment, '放置泵浦', page.home],
    [panel, '放置受信總機', page.board],
  ]) {
    await json(
      await send('POST', '/api/equipment', {
        id,
        name,
        subsystemId: 'hvac',
        pageId,
      }),
      201,
    );
  }
  const id = { fault: crypto.randomUUID(), start: crypto.randomUUID() };
  const points = [
    {
      id: id.fault,
      name: '故障',
      addressId: coil[0],
      decode: { mode: 'direct' },
    },
    {
      id: id.start,
      name: '啟停',
      addressId: coil[1],
      decode: { mode: 'direct' },
      writable: true,
    },
  ];
  const path = '/api/equipment/' + equipment;
  const pointsPath = path + '/points';
  const published = await json(
    await send('PUT', pointsPath, {
      revision: 0,
      runPointId: null,
      cardRows: [],
      points,
    }),
  );
  assert.deepEqual(
    published.points.map((point) => point.placements),
    [[], []],
  );

  const water = { subsystemId: 'water', pageId: page.water };
  const sameSubsystem = { subsystemId: 'hvac', pageId: page.water };
  const put = (target, placements, cookie) =>
    send('PUT', target + '/placements', { placements }, cookie);
  const listed = async () =>
    (await json(await send('GET', '/api/equipment'))).find(
      (item) => item.id === equipment,
    );
  const pointViews = async () =>
    (await json(await send('GET', pointsPath))).points;
  const pointPath = pointsPath + '/' + id.fault;
  const bySubsystem = (list) =>
    [...list].sort((a, b) => a.subsystemId.localeCompare(b.subsystemId));

  assert.deepEqual(await json(await put(path, [water, sameSubsystem])), {
    placements: [sameSubsystem, water],
  });
  assert.deepEqual(bySubsystem((await listed()).placements), [
    sameSubsystem,
    water,
  ]);
  assert.deepEqual(await json(await put(pointPath, [water])), {
    placements: [water],
  });
  assert.deepEqual(
    (await pointViews()).map((point) => point.placements),
    [[water], []],
  );
  // 讀到的內容原樣送回發布：placements 不算點位變更
  const view = await json(await send('GET', pointsPath));
  const preview = await json(
    await send('POST', path + '/point-previews', {
      revision: view.revision,
      runPointId: null,
      cardRows: [],
      points: view.points,
    }),
  );
  assert.deepEqual(preview.diff.changed, []);
  assert.equal(
    await auditTargetName(send, 'equipment.update', equipment),
    '空調 / 放置所在頁 / 放置泵浦',
  );

  const rejected = async (target, placements, code) => {
    const response = await put(target, placements);
    const body = await json(response, 400);
    assert.deepEqual(
      body.details.map((error) => error.code),
      [code],
      JSON.stringify(body),
    );
  };
  for (const target of [path, pointPath]) {
    await rejected(
      target,
      [{ subsystemId: 'hvac', pageId: page.board }],
      'boardPage',
    );
    await rejected(
      target,
      [{ subsystemId: 'water', pageId: page.home }],
      'pageNotConfigured',
    );
    await rejected(
      target,
      [{ subsystemId: 'lighting', pageId: page.lighting }],
      'dedicatedScreen',
    );
    await rejected(target, [water, water], 'duplicate');
    assert.equal((await put(target, [water], operator)).status, 403);
    assert.equal((await send('PUT', target + '/placements', {})).status, 400);
  }
  // 所在頁面已固定出現整台設備；單一點位仍可另外放上同一頁
  const home = { subsystemId: 'hvac', pageId: page.home };
  await rejected(path, [home], 'homePage');
  assert.deepEqual(await json(await put(pointPath, [home])), {
    placements: [home],
  });
  await json(await put(pointPath, [water]));
  await rejected('/api/equipment/' + panel, [water], 'boardHome');
  await rejected(pointsPath + '/' + id.start, [water], 'writable');
  assert.equal(
    (await put('/api/equipment/' + crypto.randomUUID(), [])).status,
    404,
  );
  assert.equal(
    (await put(pointsPath + '/' + crypto.randomUUID(), [])).status,
    404,
  );
  assert.equal(
    (await put('/api/equipment/' + panel + '/points/' + id.fault, [])).status,
    404,
  );
  assert.deepEqual(
    bySubsystem((await listed()).placements),
    [sameSubsystem, water],
    '拒絕後內容不變',
  );

  // 取消勾選移除該頁的標記位置
  const layout = '/api/subsystem-graphics/water/pages/' + page.water;
  const at = (equipmentId) => ({ equipmentId, x: 10, y: 20 });
  await json(
    await send('PUT', layout, {
      version: 0,
      lights: [],
      positions: [at(equipment), at('point:' + id.fault)],
    }),
  );
  await json(await put(path, [sameSubsystem]));
  assert.deepEqual((await json(await send('GET', layout))).positions, [
    at('point:' + id.fault),
  ]);
  await json(await put(pointPath, []));
  assert.deepEqual((await json(await send('GET', layout))).positions, []);

  // 所在頁面換到另外放置的頁面、改為點位總表、點位改為可控制時，不再適用的放置一併移除
  await json(await put(path, [water, sameSubsystem]));
  await json(await put(pointPath, [water, sameSubsystem]));
  const edit = { name: '放置泵浦', subsystemId: 'hvac', pageId: page.water };
  const current = await listed();
  const moved = await json(
    await send('PUT', path, { ...edit, revision: current.revision }),
  );
  assert.deepEqual(moved.placements, [water]);
  assert.deepEqual(
    bySubsystem((await pointViews())[0].placements),
    [sameSubsystem, water],
    '單一點位不隨設備所在頁面移除',
  );
  await json(
    await send('PUT', pointsPath, {
      revision: moved.revision,
      runPointId: null,
      cardRows: [],
      points: [{ ...points[0], writable: true }, points[1]],
    }),
  );
  assert.deepEqual((await pointViews())[0].placements, []);
  await json(
    await send('PUT', pointsPath, {
      revision: moved.revision + 1,
      runPointId: null,
      cardRows: [],
      points,
    }),
  );
  await json(await put(pointPath, [water]));
  const boardEdit = await json(
    await send('PUT', path, {
      ...edit,
      revision: moved.revision + 2,
      pageId: page.board,
    }),
  );
  assert.deepEqual(boardEdit.placements, []);
  assert.deepEqual((await pointViews())[0].placements, []);

  // 子系統取消使用頁面、刪除點位與設備時放置一併移除
  await json(
    await send('PUT', path, { ...edit, revision: boardEdit.revision }),
  );
  await json(await put(path, [water]));
  await json(await put(pointPath, [water]));
  await saveSite(
    pages,
    subsystems.map((item) =>
      item.id === 'water' ? { ...item, enabled: false, pageIds: [] } : item,
    ),
  );
  assert.deepEqual((await listed()).placements, []);
  assert.deepEqual((await pointViews())[0].placements, []);
  await saveSite(pages, subsystems);
  await json(await put(path, [water]));
  await json(await put(pointPath, [water]));
  const placements = async () =>
    (
      await client.query(`
    SELECT (SELECT count(*)::int FROM scada_equipment_placements) AS equipment,
      (SELECT count(*)::int FROM scada_point_placements) AS point`)
    ).rows[0];
  assert.deepEqual(await placements(), { equipment: 1, point: 1 });
  assert.equal((await send('DELETE', path)).status, 204);
  assert.deepEqual(await placements(), { equipment: 0, point: 0 });

  assert.equal((await send('DELETE', '/api/equipment/' + panel)).status, 204);
  // 採集可能同時寫入讀值：鎖住讀值表，連同讀值一起刪除
  await client.query('BEGIN');
  await client.query(
    'LOCK TABLE scada_point_samples IN SHARE ROW EXCLUSIVE MODE',
  );
  await client.query(
    'DELETE FROM scada_modbus_points WHERE point_id = ANY($1)',
    [coil],
  );
  await client.query(
    'DELETE FROM scada_point_samples WHERE point_id IN (SELECT id FROM scada_points WHERE device_id = $1)',
    [device.id],
  );
  await client.query('DELETE FROM scada_points WHERE device_id = $1', [
    device.id,
  ]);
  await client.query('COMMIT');
  await client.query('DELETE FROM scada_modbus_devices WHERE device_id = $1', [
    device.id,
  ]);
  await client.query('DELETE FROM scada_devices WHERE id = $1', [device.id]);
  await client.query('DELETE FROM scada_modbus_connections WHERE id = $1', [
    link.id,
  ]);
  await saveSite(original.pages, original.subsystems);
  console.log(
    'PASS: equipment-points / placements on other plan pages are validated and follow page and point removal',
  );
}

// 位元欄位、多位元組合、BCD 與無效值、倍率取 10 的次方：保存、讀回、位址啟用與驗證（解碼運算由單元測試驗證）。
async function verifyAdvancedDecoding(client, send, errorCodes, page) {
  const {
    rows: [link],
  } = await client.query(`
    INSERT INTO scada_modbus_connections (id, transport, host, port)
    VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', 10) RETURNING id`);
  const {
    rows: [device],
  } = await client.query(
    `
    WITH device AS (
      INSERT INTO scada_devices (category_code, name, protocol) VALUES ('hvac', 'IO-ATS', 'modbus') RETURNING id
    ), settings AS (
      INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id) SELECT id, $1, 'tcp', 3 FROM device
    ) SELECT id FROM device`,
    [link.id],
  );
  const address = {};
  for (const [key, area, number] of [
    ['c0', 'coil', 0],
    ['c1', 'coil', 1],
    ['c2', 'coil', 2],
    ['f0', 'holdingRegister', 20],
    ['b0', 'holdingRegister', 30],
    ['b1', 'holdingRegister', 31],
    ['unit', 'holdingRegister', 40],
  ]) {
    const {
      rows: [point],
    } = await client.query(
      `
      WITH point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
      INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, $3, $4 FROM point RETURNING point_id`,
      [device.id, 'ATS ' + key, area, number],
    );
    address[key] = point.point_id;
  }
  const equipment = crypto.randomUUID();
  assert.equal(
    (
      await send('POST', '/api/equipment', {
        id: equipment,
        name: '切換盤 ATS-1',
        subsystemId: 'hvac',
        pageId: page,
      })
    ).status,
    201,
  );
  const path = '/api/equipment/' + equipment + '/points';
  const id = {
    ats: crypto.randomUUID(),
    mode: crypto.randomUUID(),
    meter: crypto.randomUUID(),
    water: crypto.randomUUID(),
  };
  const points = [
    {
      id: id.ats,
      name: 'ATS 回授',
      addressId: address.c0,
      decode: { mode: 'bitCombo', additionalAddressIds: [address.c1] },
      states: [
        { code: 2, text: '台電供電' },
        { code: 1, text: '發電機供電', level: 3 },
      ],
    },
    {
      id: id.mode,
      name: '運轉模式',
      addressId: address.f0,
      decode: { mode: 'bitField', bit: 2, bitCount: 3 },
      states: [
        { code: 0, text: '停止' },
        { code: 5, text: '運轉' },
      ],
    },
    {
      id: id.meter,
      name: '用水量',
      addressId: address.b0,
      unit: 'm³',
      decode: {
        mode: 'registers',
        format: 'bcd32',
        lowWordFirst: true,
        decimalPlaces: 2,
        invalidRaw: 4294967295,
        multiplierSourceId: address.unit,
        multiplierIsPower: true,
      },
    },
  ];
  const body = { revision: 0, runPointId: null, cardRows: [], points };
  const published = await send('PUT', path, body);
  assert.equal(published.status, 200, await published.clone().text());
  const saved = await published.json();
  const byName = (name) => saved.points.find((point) => point.name === name);
  assert.deepEqual(byName('ATS 回授').decode, {
    mode: 'bitCombo',
    bit: null,
    format: null,
    lowWordFirst: false,
    swapBytes: false,
    decimalPlaces: 0,
    decimalPlacesSourceId: null,
    multiplier: 1,
    multiplierSourceId: null,
    invert: false,
    bitCount: null,
    invalidRaw: null,
    multiplierIsPower: false,
    additionalAddressIds: [address.c1],
  });
  assert.deepEqual(
    [
      byName('運轉模式').decode.mode,
      byName('運轉模式').decode.bit,
      byName('運轉模式').decode.bitCount,
    ],
    ['bitField', 2, 3],
  );
  const meter = byName('用水量').decode;
  assert.deepEqual(
    [
      meter.format,
      meter.lowWordFirst,
      meter.decimalPlaces,
      meter.invalidRaw,
      meter.multiplierIsPower,
      meter.multiplierSourceId,
    ],
    ['bcd32', true, 2, 4294967295, true, address.unit],
  );
  assert.deepEqual(
    byName('ATS 回授').states.map((state) => [state.code, state.text]),
    [
      [1, '發電機供電'],
      [2, '台電供電'],
    ],
  );
  const enabled = Object.fromEntries(
    (
      await client.query(
        'SELECT id, enabled FROM scada_points WHERE device_id = $1',
        [device.id],
      )
    ).rows.map((row) => [row.id, row.enabled]),
  );
  assert.deepEqual(
    ['c0', 'c1', 'c2', 'f0', 'b0', 'b1', 'unit'].map(
      (key) => enabled[address[key]],
    ),
    [true, true, false, true, true, true, true],
    '組合的各位元、位元欄位暫存器、BCD 的兩個暫存器與倍率來源都啟用',
  );
  console.log(
    'PASS: equipment-points / bit field, bit combination, BCD with invalid value and power-of-ten scale',
  );

  const next = { ...body, revision: 1, points: saved.points };
  const extra = (point) => ({
    ...next,
    points: [
      ...saved.points,
      { id: crypto.randomUUID(), name: '附加', ...point },
    ],
  });
  assert.deepEqual(
    await errorCodes(
      await send(
        'PUT',
        path,
        extra({
          addressId: address.f0,
          decode: { mode: 'bitField', bit: 15, bitCount: 3 },
        }),
      ),
    ),
    ['invalidDecoding'],
  );
  assert.deepEqual(
    await errorCodes(
      await send(
        'PUT',
        path,
        extra({
          addressId: address.f0,
          decode: { mode: 'bitField', bit: 4, bitCount: 2 },
        }),
      ),
    ),
    ['conflict'],
  );
  assert.deepEqual(
    await errorCodes(
      await send(
        'PUT',
        path,
        extra({
          addressId: address.c2,
          decode: { mode: 'bitCombo', additionalAddressIds: [address.c0] },
          states: [{ code: 1, text: 'x' }],
        }),
      ),
    ),
    ['conflict'],
  );
  assert.deepEqual(
    await errorCodes(
      await send(
        'PUT',
        path,
        extra({
          addressId: address.c2,
          decode: {
            mode: 'bitCombo',
            additionalAddressIds: [crypto.randomUUID()],
          },
          states: [{ code: 1, text: 'x' }],
        }),
      ),
    ),
    ['unknownAddress'],
  );
  assert.deepEqual(
    await errorCodes(
      await send(
        'PUT',
        path,
        extra({
          addressId: address.c2,
          decode: { mode: 'bitCombo', additionalAddressIds: [address.c0] },
        }),
      ),
    ),
    ['invalidState', 'invalidDecoding'],
  );
  assert.deepEqual(
    await errorCodes(
      await send(
        'PUT',
        path,
        extra({
          addressId: address.b0,
          decode: {
            mode: 'registers',
            format: 'bcd16',
            multiplierIsPower: true,
          },
        }),
      ),
    ),
    ['invalidDecoding'],
  );
  console.log(
    'PASS: equipment-points / advanced decoding validation and bit range conflicts',
  );
  // 釋放位址：留下啟用的位址會讓採集每輪多連一次連不上的主機，拖慢後面的驗收
  assert.equal(
    (await send('DELETE', '/api/equipment/' + equipment)).status,
    204,
  );
  const stillEnabled = await client.query(
    'SELECT count(*)::int AS count FROM scada_points WHERE device_id = $1 AND enabled',
    [device.id],
  );
  assert.equal(stillEnabled.rows[0].count, 0);
}

// 點位警報修改生效後建立警報規則，並依條件觸發與恢復（OpenSpec add-equipment-point-mapping / 警報）。
async function verifyPointAlarms(client, url, send, errorCodes, page) {
  const {
    rows: [device],
  } = await client.query(`
    INSERT INTO scada_devices (category_code, name, protocol) VALUES ('hvac', 'Simulated AHU', 'simulation') RETURNING id`);
  const source = {};
  for (const key of ['fault', 'temp', 'mode', 'trip', 'level']) {
    const address = crypto.randomUUID();
    const {
      rows: [point],
    } = await client.query(
      `
      WITH new_point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
      INSERT INTO scada_point_bindings (point_id, address) SELECT id, $3 FROM new_point RETURNING point_id`,
      [device.id, key, address],
    );
    source[key] = { address, id: point.point_id };
  }
  const set = async (key, value) =>
    assert.equal(
      (await send('PUT', '/api/simulator/' + source[key].address, { value }))
        .status,
      204,
    );
  const equipment = crypto.randomUUID();
  assert.equal(
    (
      await send('POST', '/api/equipment', {
        id: equipment,
        name: '空調箱 AHU-A',
        subsystemId: 'hvac',
        pageId: page,
      })
    ).status,
    201,
  );
  const path = '/api/equipment/' + equipment + '/points';
  const id = {
    fault: crypto.randomUUID(),
    temp: crypto.randomUUID(),
    mode: crypto.randomUUID(),
    trip: crypto.randomUUID(),
    level: crypto.randomUUID(),
  };
  const points = [
    {
      id: id.fault,
      name: '故障',
      addressId: source.fault.id,
      decode: { mode: 'direct' },
      alarm: { enabled: true, condition: 'on', text: '空調箱故障', level: 1 },
    },
    {
      id: id.temp,
      name: '溫度',
      addressId: source.temp.id,
      decode: { mode: 'registers', format: 'uint16' },
      alarm: {
        enabled: true,
        condition: 'above',
        threshold: 28.5,
        text: '溫度過高',
        level: 3,
        armingSwitch: true,
      },
    },
    {
      id: id.mode,
      name: '運轉模式',
      addressId: source.mode.id,
      decode: { mode: 'codeMap' },
      states: [
        { code: 0, text: '停止' },
        { code: 1, text: '運轉', level: 5 },
        { code: 2, text: '故障', level: 1 },
      ],
      alarm: { enabled: true, condition: 'code', text: '運轉模式', level: 3 },
    },
    // 常閉故障接點：反向後邏輯值 1＝故障，原始值 0 時應警報
    {
      id: id.trip,
      name: '常閉故障',
      addressId: source.trip.id,
      decode: { mode: 'direct', invert: true },
      alarm: { enabled: true, condition: 'on', text: '常閉接點故障', level: 1 },
    },
    {
      id: id.level,
      name: '水位',
      addressId: source.level.id,
      decode: { mode: 'registers', format: 'uint16' },
      alarm: {
        enabled: true,
        condition: 'below',
        threshold: 20,
        text: '低水位',
        level: 3,
      },
    },
  ];
  for (const key of ['fault', 'temp', 'mode']) await set(key, 0);
  await set('trip', 1);
  await set('level', 50);
  const published = await send('PUT', path, {
    revision: 0,
    runPointId: null,
    cardRows: [],
    points,
  });
  assert.equal(published.status, 200, await published.clone().text());

  const rules = async () =>
    (
      await client.query(
        `
    SELECT r.name, r.category, r.priority, r.page_path, r.origin_code, s.condition, s.threshold, s.active_value, s.has_arming
    FROM scada_alarm_rules r JOIN scada_alarm_sources s ON s.rule_id = r.id
    WHERE r.origin_point_id = ANY($1) ORDER BY r.name`,
        [Object.values(id)],
      )
    ).rows;
  const view = (row) => [
    row.name,
    row.priority,
    row.condition,
    row.threshold,
    Number(row.active_value),
    row.origin_code === null ? null : Number(row.origin_code),
  ];
  const created = (await rules())
    .map(view)
    .sort((a, b) => a[0].localeCompare(b[0]));
  assert.deepEqual(
    created,
    [
      ['溫度過高', 3, 'above', 28.5, 0, null],
      ['空調箱故障', 1, 'equals', null, 1, null],
      ['運轉模式：故障', 1, 'equals', null, 2, 2],
      ['運轉模式：運轉', 5, 'equals', null, 1, 1],
      ['常閉接點故障', 1, 'equals', null, 1, null],
      ['低水位', 3, 'below', 20, 0, null],
    ].sort((a, b) => a[0].localeCompare(b[0])),
    '每個條件與有等級的代碼各一條規則，停止沒有等級不產生規則',
  );
  const all = await rules();
  assert.ok(
    all.every(
      (row) =>
        row.category === 'hvac' &&
        row.page_path === '/monitoring/subsystems/hvac?page=' + page,
    ),
  );
  assert.deepEqual(
    all.filter((row) => row.has_arming).map((row) => row.name),
    ['溫度過高'],
  );

  const eventOf = async (name, active) => {
    for (let attempt = 0; attempt < 150; attempt++) {
      const { rows } = await client.query(
        `
        SELECT e.recovered_at FROM scada_alarm_events e JOIN scada_alarm_rules r ON r.id = e.rule_id
        WHERE r.name = $1 AND r.origin_point_id = ANY($2) ORDER BY e.raised_at DESC LIMIT 1`,
        [name, Object.values(id)],
      );
      if (rows.length === 1 && (rows[0].recovered_at === null) === active)
        return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.fail('警報 ' + name + ' 沒有達到預期狀態 ' + active);
  };
  await set('fault', 1);
  await eventOf('空調箱故障', true);
  await set('fault', 0);
  await eventOf('空調箱故障', false);
  await set('temp', 30);
  await eventOf('溫度過高', true);
  await set('temp', 20);
  await eventOf('溫度過高', false);
  await set('mode', 2);
  await eventOf('運轉模式：故障', true);
  await set('mode', 1);
  await eventOf('運轉模式：運轉', true);
  await eventOf('運轉模式：故障', false);
  await set('mode', 0);
  await eventOf('運轉模式：運轉', false);
  await set('trip', 0);
  await eventOf('常閉接點故障', true);
  await set('trip', 1);
  await eventOf('常閉接點故障', false);
  await set('level', 10);
  await eventOf('低水位', true);
  await set('level', 40);
  await eventOf('低水位', false);
  console.log(
    'PASS: equipment-points / point alarms trigger above, below, by code and inverted contact',
  );

  // 資料不完整：讀值無效時警報維持發生並標示不完整，恢復有效且正常後才恢復
  await set('temp', 30);
  await eventOf('溫度過高', true);
  await set('temp', null);
  const incomplete = async (name, expected) => {
    for (let attempt = 0; attempt < 150; attempt++) {
      const { rows } = await client.query(
        `
        SELECT e.incomplete, e.recovered_at FROM scada_alarm_events e JOIN scada_alarm_rules r ON r.id = e.rule_id
        WHERE r.name = $1 AND r.origin_point_id = ANY($2) ORDER BY e.raised_at DESC LIMIT 1`,
        [name, Object.values(id)],
      );
      if (rows[0]?.incomplete === expected && rows[0].recovered_at === null)
        return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.fail('警報 ' + name + ' 的資料不完整標示不是 ' + expected);
  };
  await incomplete('溫度過高', true);
  await set('temp', 20);
  await eventOf('溫度過高', false);
  console.log(
    'PASS: equipment-points / invalid readings keep the alarm raised and marked incomplete',
  );

  // 警報群組：成員以自己的條件觸發群組規則，只產生一則群組警報；儲存設備不影響群組成員；離開群組恢復單點警報
  const groupResponse = await send('POST', '/api/alarm-rules', {
    name: 'AHU 群組',
    category: 'hvac',
    priority: 1,
    pagePath: null,
    sources: [
      { pointId: id.temp, activeValue: 1 },
      { pointId: id.mode, activeValue: 1 },
    ],
  });
  assert.equal(groupResponse.status, 201);
  const group = (await groupResponse.json()).id;
  assert.equal(
    (
      await send('PUT', path, {
        revision: 1,
        runPointId: null,
        cardRows: [],
        points,
      })
    ).status,
    200,
  );
  const members = await client.query(
    'SELECT point_id FROM scada_alarm_sources WHERE rule_id = $1 ORDER BY point_id',
    [group],
  );
  assert.deepEqual(
    members.rows.map((row) => row.point_id),
    [id.temp, id.mode].sort(),
    '儲存設備點位後群組成員仍在',
  );
  const counts = async () =>
    (
      await client.query(
        `
    SELECT count(*) FILTER (WHERE e.rule_id = $1)::int AS group, count(*) FILTER (WHERE r.origin_point_id = ANY($2))::int AS own
    FROM scada_alarm_events e JOIN scada_alarm_rules r ON r.id = e.rule_id`,
        [group, Object.values(id)],
      )
    ).rows[0];
  const before = await counts();
  await set('temp', 30);
  await set('mode', 2);
  for (
    let attempt = 0;
    attempt < 150 && (await counts()).group === before.group;
    attempt++
  )
    await new Promise((resolve) => setTimeout(resolve, 100));
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const {
    rows: [raisedGroup],
  } = await client.query(
    'SELECT triggered_point_ids FROM scada_alarm_events WHERE rule_id = $1 AND recovered_at IS NULL',
    [group],
  );
  assert.deepEqual(
    [...raisedGroup.triggered_point_ids].sort(),
    [id.temp, id.mode].sort(),
    '群組警報保留觸發的成員',
  );
  assert.deepEqual(
    await counts(),
    { group: before.group + 1, own: before.own },
    '成員觸發只產生一則群組警報',
  );
  await set('temp', 20);
  await set('mode', 0);
  for (let attempt = 0; attempt < 150; attempt++) {
    const { rows } = await client.query(
      'SELECT 1 FROM scada_alarm_events WHERE rule_id = $1 AND recovered_at IS NULL',
      [group],
    );
    if (rows.length === 0) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await client.query('DELETE FROM scada_alarm_sources WHERE rule_id = $1', [
    group,
  ]);
  await set('temp', 30);
  await eventOf('溫度過高', true);
  await set('temp', 20);
  await eventOf('溫度過高', false);
  console.log(
    'PASS: equipment-points / alarm group members raise one group alarm and fall back to point alarms',
  );

  // 改點位設定時不拿舊讀值判斷：原始值 1、未反向且未設警報 → 同時打開反向與警報，邏輯值變 0，不應產生警報
  const tripEvents = async () =>
    (
      await client.query(`SELECT count(*)::int AS count FROM scada_alarm_events e
    JOIN scada_alarm_rules r ON r.id = e.rule_id WHERE r.name = '常閉接點故障'`)
    ).rows[0].count;
  const plain = points.map((point) =>
    point.id === id.trip
      ? {
          ...point,
          decode: { mode: 'direct', invert: false },
          alarm: { ...point.alarm, enabled: false },
        }
      : point,
  );
  assert.equal(
    (
      await send('PUT', path, {
        revision: 2,
        runPointId: null,
        cardRows: [],
        points: plain,
      })
    ).status,
    200,
  );
  await new Promise((resolve) => setTimeout(resolve, 2500));
  const tripBefore = await tripEvents();
  for (let round = 0; round < 3; round++) {
    // 反覆切換，讓警報判斷落在「設定已改、讀值未更新」之間的機會變大
    assert.equal(
      (
        await send('PUT', path, {
          revision: 3 + round * 2,
          runPointId: null,
          cardRows: [],
          points,
        })
      ).status,
      200,
    );
    await new Promise((resolve) => setTimeout(resolve, 2500));
    assert.equal(
      (
        await send('PUT', path, {
          revision: 4 + round * 2,
          runPointId: null,
          cardRows: [],
          points: plain,
        })
      ).status,
      200,
    );
    await new Promise((resolve) => setTimeout(resolve, 2500));
  }
  assert.equal(
    await tripEvents(),
    tripBefore,
    '改設定的瞬間不應以舊讀值產生假警報',
  );
  console.log(
    'PASS: equipment-points / changing point settings does not raise alarms from stale readings',
  );

  // 關閉警報與移除點位後規則刪除；歷史事件保留發生當時的內容，發生中的事件同時記錄復歸
  await set('fault', 1);
  await eventOf('空調箱故障', true);
  await set('temp', 30);
  await eventOf('溫度過高', true);
  const history = async () =>
    (
      await (
        await send('GET', '/api/alarms?limit=1000&equipmentId=' + equipment)
      ).json()
    ).filter((item) => ['空調箱故障', '溫度過高'].includes(item.name));
  const occurred = await history();
  const running = occurred.filter((item) => !item.recoveredAt);
  assert.deepEqual(
    running.map((item) => item.name).sort(),
    ['溫度過高', '空調箱故障'].sort(),
  );
  const next = {
    revision: 9,
    runPointId: null,
    cardRows: [],
    points: [
      { ...points[0], alarm: { ...points[0].alarm, enabled: false } },
      points[2],
    ],
  };
  assert.equal((await send('PUT', path, next)).status, 200);
  assert.deepEqual(
    (await rules()).map((row) => row.name).sort(),
    ['運轉模式：故障', '運轉模式：運轉'].sort(),
  );
  const kept =
    await client.query(`SELECT count(*)::int AS count FROM scada_alarm_rules
    WHERE name IN ('空調箱故障', '溫度過高')`);
  assert.equal(kept.rows[0].count, 0, '有事件紀錄的規則也一併刪除');
  const after = await history();
  const content = (list) =>
    list.map(
      ({
        id,
        name,
        category,
        priority,
        level,
        equipmentName,
        pointName,
        raisedAt,
      }) => ({
        id,
        name,
        category,
        priority,
        level,
        equipmentName,
        pointName,
        raisedAt,
      }),
    );
  assert.deepEqual(content(after), content(occurred), '規則刪除後歷史內容不變');
  assert.ok(
    after.every((item) => item.category === 'hvac' && item.recoveredAt),
    '發生中的事件記錄復歸',
  );
  for (const item of running) {
    const current = after.find((entry) => entry.id === item.id);
    assert.equal(current.acknowledgedAt, null);
    assert.equal(
      (await send('PUT', '/api/alarms/' + item.id + '/acknowledgement')).status,
      204,
      '復歸後仍可確認',
    );
  }
  assert.ok(
    (await history())
      .filter((item) => running.some((entry) => entry.id === item.id))
      .every((item) => item.acknowledgedAt),
  );
  assert.equal(
    (await send('DELETE', '/api/equipment/' + equipment)).status,
    204,
  );
  assert.deepEqual(await rules(), [], '刪除設備後點位警報規則一併移除');
  console.log(
    'PASS: equipment-points / disabling alarms and removing points clean up generated rules',
  );
}

// 警報事件保存發生當下的內容（OpenSpec add-equipment-point-mapping / 警報事件紀錄內容）。
async function verifyAlarmEventSnapshots(client, url, send, f5, f6) {
  const makePoint = async (name) => {
    const {
      rows: [device],
    } = await client.query(
      `
      INSERT INTO scada_devices (category_code, name, protocol) VALUES ('hvac', $1, 'simulation') RETURNING id`,
      [name],
    );
    const address = crypto.randomUUID();
    const {
      rows: [point],
    } = await client.query(
      `
      WITH new_point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
      INSERT INTO scada_point_bindings (point_id, address) SELECT id, $3 FROM new_point RETURNING point_id`,
      [device.id, name, address],
    );
    return { address, id: point.point_id };
  };
  const set = async (source, value) =>
    assert.equal(
      (await send('PUT', '/api/simulator/' + source.address, { value })).status,
      204,
    );
  const alarms = async (query) => {
    const response = await send(
      'GET',
      '/api/alarms?state=all&limit=1000' + query,
    );
    assert.equal(response.status, 200);
    return response.json();
  };
  const waitFor = async (query, predicate, message) => {
    for (let attempt = 0; attempt < 150; attempt++) {
      const found = (await alarms(query)).find(predicate);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.fail(message);
  };

  const [fault, other, tank, mode] = [
    await makePoint('快照故障'),
    await makePoint('快照他頁故障'),
    await makePoint('快照水位'),
    await makePoint('快照模式'),
  ];
  for (const source of [fault, other, mode]) await set(source, 0);
  await set(tank, 50);
  const create = async (name, pageId) => {
    const id = crypto.randomUUID();
    assert.equal(
      (
        await send('POST', '/api/equipment', {
          id,
          name,
          subsystemId: 'hvac',
          pageId,
        })
      ).status,
      201,
    );
    return id;
  };
  const ahu = await create('空調箱 AHU-S1', f5);
  const away = await create('空調箱 AHU-S2', f6);
  const ids = {
    fault: crypto.randomUUID(),
    tank: crypto.randomUUID(),
    mode: crypto.randomUUID(),
    other: crypto.randomUUID(),
  };
  const faultPoint = (level) => ({
    id: ids.fault,
    name: '故障',
    addressId: fault.id,
    decode: { mode: 'direct' },
    offText: '正常',
    onText: '故障',
    alarm: { enabled: true, condition: 'on', text: '快照空調箱故障', level },
  });
  const tankPoint = {
    id: ids.tank,
    name: '水位',
    addressId: tank.id,
    decode: { mode: 'registers', format: 'uint16' },
    unit: 'cm',
    alarm: {
      enabled: true,
      condition: 'below',
      threshold: 20,
      text: '快照低水位',
      level: 3,
    },
  };
  const modePoint = {
    id: ids.mode,
    name: '運轉模式',
    addressId: mode.id,
    decode: { mode: 'codeMap' },
    states: [
      { code: 0, text: '停止' },
      { code: 2, text: '過載', level: 5 },
    ],
    alarm: { enabled: true, condition: 'code', text: '快照模式', level: 3 },
  };
  const otherPoint = {
    id: ids.other,
    name: '故障',
    addressId: other.id,
    decode: { mode: 'direct' },
    offText: '正常',
    onText: '故障',
    alarm: { enabled: true, condition: 'on', text: '快照他頁故障', level: 1 },
  };
  const revisionOf = async (id) =>
    (await (await send('GET', '/api/equipment/' + id + '/points')).json())
      .revision;
  const publish = async (id, points) => {
    const response = await send('PUT', '/api/equipment/' + id + '/points', {
      revision: await revisionOf(id),
      runPointId: null,
      cardRows: [],
      points,
    });
    assert.equal(response.status, 200, await response.clone().text());
  };
  await publish(ahu, [faultPoint(1), tankPoint, modePoint]);
  await publish(away, [otherPoint]);

  await set(fault, 1);
  const first = await waitFor(
    '&equipmentId=' + ahu,
    (item) => item.alarmText === '快照空調箱故障' && item.recoveredAt === null,
    '沒有產生故障警報事件',
  );
  assert.deepEqual(
    {
      level: first.level,
      priority: first.priority,
      subsystemId: first.subsystemId,
      subsystemName: first.subsystemName,
      pageId: first.pageId,
      pageName: first.pageName,
      equipmentId: first.equipmentId,
      equipmentName: first.equipmentName,
      pointId: first.pointId,
      pointName: first.pointName,
      stateText: first.stateText,
      triggerValue: first.triggerValue,
    },
    {
      level: '重大',
      priority: 1,
      subsystemId: 'hvac',
      subsystemName: '空調',
      pageId: f5,
      pageName: '5F',
      equipmentId: ahu,
      equipmentName: '空調箱 AHU-S1',
      pointId: ids.fault,
      pointName: '故障',
      stateText: '故障',
      triggerValue: 1,
    },
  );
  await set(tank, 10);
  const low = await waitFor(
    '&equipmentId=' + ahu,
    (item) => item.alarmText === '快照低水位',
    '沒有產生低水位警報事件',
  );
  assert.deepEqual(
    [low.level, low.stateText, low.triggerValue],
    ['一般', '低於 20cm', 10],
  );
  await set(mode, 2);
  const overload = await waitFor(
    '&equipmentId=' + ahu,
    (item) => item.alarmText === '快照模式：過載',
    '沒有產生多狀態警報事件',
  );
  assert.deepEqual(
    [overload.level, overload.stateText, overload.triggerValue],
    ['提示', '過載', 2],
  );
  await set(other, 1);
  const away1 = await waitFor(
    '&equipmentId=' + away,
    (item) => item.alarmText === '快照他頁故障',
    '沒有產生其他頁面的警報事件',
  );
  console.log(
    'PASS: equipment-points / alarm events keep the content at the moment they were raised',
  );

  // 之後改設備名稱與等級，已發生的事件不變；新事件才用新內容
  await set(fault, 0);
  await waitFor(
    '&equipmentId=' + ahu,
    (item) => item.id === first.id && item.recoveredAt !== null,
    '故障警報沒有恢復',
  );
  const edit = await send('PUT', '/api/equipment/' + ahu, {
    revision: await revisionOf(ahu),
    name: '空調箱 AHU-S1A',
    subsystemId: 'hvac',
    pageId: f5,
    showBesidePlan: false,
  });
  assert.equal(edit.status, 200, await edit.clone().text());
  await publish(ahu, [faultPoint(3), tankPoint, modePoint]);
  const kept = (await alarms('&equipmentId=' + ahu)).find(
    (item) => item.id === first.id,
  );
  assert.deepEqual(
    [
      kept.level,
      kept.priority,
      kept.equipmentName,
      kept.pageName,
      kept.stateText,
      kept.alarmText,
    ],
    ['重大', 1, '空調箱 AHU-S1', '5F', '故障', '快照空調箱故障'],
    '改名與改等級不影響已發生的事件',
  );
  await set(fault, 1);
  const renamed = await waitFor(
    '&equipmentId=' + ahu,
    (item) => item.alarmText === '快照空調箱故障' && item.id !== first.id,
    '改名後沒有產生新事件',
  );
  assert.deepEqual(
    [renamed.level, renamed.priority, renamed.equipmentName],
    ['一般', 3, '空調箱 AHU-S1A'],
    '新事件使用新名稱與等級',
  );
  console.log(
    'PASS: equipment-points / renaming and changing level do not alter past alarm events',
  );

  // 依頁面、等級、子系統、設備查詢即時與歷史，並可匯出
  const ofQuery = async (query) => (await alarms(query)).map((item) => item.id);
  const byPageAndLevel = await alarms(
    '&pageId=' + f5 + '&level=' + encodeURIComponent('重大'),
  );
  assert.ok(byPageAndLevel.some((item) => item.id === first.id));
  assert.ok(
    !byPageAndLevel.some(
      (item) => item.id === renamed.id || item.id === away1.id,
    ),
  );
  assert.ok(
    byPageAndLevel.every((item) => item.pageId === f5 && item.level === '重大'),
  );
  assert.ok((await ofQuery('&pageId=' + f6)).includes(away1.id));
  assert.ok(!(await ofQuery('&pageId=' + f6)).includes(first.id));
  assert.deepEqual(await ofQuery('&equipmentId=' + away), [away1.id]);
  assert.ok(
    (
      await ofQuery('&subsystem=hvac&level=' + encodeURIComponent('一般'))
    ).includes(renamed.id),
  );
  assert.ok(!(await ofQuery('&subsystem=power')).includes(first.id));
  const live = await (
    await send(
      'GET',
      '/api/alarms?state=active&pageId=' +
        f6 +
        '&level=' +
        encodeURIComponent('重大'),
    )
  ).json();
  assert.ok(
    live.some((item) => item.id === away1.id) &&
      live.every((item) => item.pageId === f6 && item.level === '重大'),
  );
  assert.equal(
    (
      await send(
        'GET',
        '/api/alarms?state=all&level=' + encodeURIComponent('緊急'),
      )
    ).status,
    400,
  );
  const exported = await send(
    'GET',
    '/api/alarms?state=all&format=csv&equipmentId=' + ahu,
  );
  assert.equal(exported.status, 200);
  assert.ok(exported.headers.get('content-type').startsWith('text/csv'));
  const lines = (await exported.text()).replace(/^﻿/, '').trim().split(/\r?\n/);
  assert.ok(
    lines[0].startsWith(
      '發生時間,等級,子系統,頁面,設備,點位,狀態,觸發值,警報文字,恢復時間,確認時間,確認人',
    ),
  );
  assert.ok(
    lines.some((line) =>
      line.includes('重大,空調,5F,空調箱 AHU-S1,故障,故障,1,快照空調箱故障'),
    ),
  );
  assert.ok(
    lines.some((line) =>
      line.includes('一般,空調,5F,空調箱 AHU-S1A,故障,故障,1,快照空調箱故障'),
    ),
  );
  assert.equal(
    (await send('GET', '/api/alarms?state=all&format=xml')).status,
    400,
  );
  console.log(
    'PASS: equipment-points / alarm events filter by page, level, subsystem and equipment and export to CSV',
  );

  await set(fault, 0);
  await set(other, 0);
  assert.equal((await send('DELETE', '/api/equipment/' + ahu)).status, 204);
  assert.equal((await send('DELETE', '/api/equipment/' + away)).status, 204);
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'equipment-points',
  seconds: 50,
  needs: ['site-configuration'],
  order: 210,
  run: async ({ url, administrator, client }) => {
    await verifyEquipmentPoints(client, url, administrator);
  },
};
