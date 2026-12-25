import assert from 'node:assert/strict';

const json = cookie => ({ Cookie: cookie, 'Content-Type': 'application/json' });

/** 照明設備的三個功能格：開關控制、狀態顯示、調光的儲存、驗證與操作員由畫面快照讀取。 */
export async function verifyLightingFunctions(client, url, administrator) {
  const send = (method, path, body, cookie = administrator) => fetch(url + path, {
    method, headers: json(cookie), body: body === undefined ? undefined : JSON.stringify(body),
  });
  const login = async (username, password) => {
    const response = await fetch(url + '/api/sessions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }),
    });
    assert.equal(response.status, 204);
    return response.headers.get('set-cookie').split(';')[0];
  };
  const operator = await login('site-operator', 'SiteOperator2026!');

  // 案場：照明子系統新增一個頁面並啟用
  const configPath = '/api/site/configuration';
  const current = await (await send('GET', configPath)).json();
  const page = crypto.randomUUID();
  const lighting = current.subsystems.find(item => item.id === 'lighting');
  const saved = await send('PUT', configPath, {
    revision: current.revision,
    pages: [...current.pages, { id: page, name: '燈控測試層' }],
    subsystems: [...current.subsystems.filter(item => item.id !== 'lighting'),
      { id: 'lighting', enabled: true, pageIds: [...(lighting?.pageIds ?? []), page] }],
  });
  assert.equal(saved.status, 200);

  // 通訊位址：Coil 開關、Discrete Input 狀態、Holding Register 調光
  const { rows: [link] } = await client.query(`
    INSERT INTO scada_modbus_connections (id, transport, host, port)
    VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', 19) RETURNING id`);
  const { rows: [device] } = await client.query(`
    WITH device AS (
      INSERT INTO scada_devices (category_code, name, protocol) VALUES ('lighting', 'LIGHT-IO', 'modbus') RETURNING id
    ), settings AS (
      INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id) SELECT id, $1, 'tcp', 7 FROM device
    ) SELECT id FROM device`, [link.id]);
  const address = async (name, area, offset) => (await client.query(`
    WITH point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
    INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, $3, $4 FROM point RETURNING point_id`,
  [device.id, name, area, offset])).rows[0].point_id;
  const [warmth, coil, discrete, register] = [await address('色溫', 'holdingRegister', 1), await address('開關', 'coil', 0), await address('狀態', 'discreteInput', 0),
    await address('亮度', 'holdingRegister', 0)];

  const id = { sw: crypto.randomUUID(), status: crypto.randomUUID(), dim: crypto.randomUUID(), temp: crypto.randomUUID() };
  const points = [
    { id: id.sw, name: '開關控制', addressId: coil, decode: { mode: 'direct' }, writable: true, offText: '關', onText: '開' },
    { id: id.status, name: '開關狀態', addressId: discrete, decode: { mode: 'direct' }, offText: '關', onText: '開' },
    { id: id.dim, name: '調光', addressId: register, decode: { mode: 'registers', format: 'uint16' }, writable: true, unit: '%' },
    { id: id.temp, name: '色溫', addressId: warmth, decode: { mode: 'registers', format: 'uint16' }, writable: true, unit: 'K' },
  ];
  const lamp = crypto.randomUUID();
  const created = await send('POST', '/api/equipment', { id: lamp, name: '功能格燈', subsystemId: 'lighting', pageId: page });
  assert.equal(created.status, 201);
  const path = '/api/equipment/' + lamp + '/points';
  const publish = (revision, lightingBody, extra = {}) => send('PUT', path, {
    revision, runPointId: id.status, cardRows: [], points, lighting: lightingBody, ...extra,
  });
  const problems = async response => {
    assert.equal(response.status, 400);
    return Object.keys((await response.json()).errors ?? {});
  };
  const stepless = { mode: 'stepless', pointId: id.dim, min: 0, max: 100 };

  // 沒有設定時為 null（舊設備沿用點位推算）
  const initial = await (await send('GET', path)).json();
  assert.equal(initial.lighting, null);
  let revision = initial.revision;
  // 儲存：開關、狀態與無段調光
  const first = await publish(revision++, { switchPointId: id.sw, dimmer: stepless });
  assert.equal(first.status, 200, await first.clone().text());
  const body = await first.json();
  assert.equal(body.runPointId, id.status);
  assert.deepEqual(body.lighting, { switchPointId: id.sw, dimmer: { mode: 'stepless', pointId: id.dim, min: 0, max: 100, steps: [] }, colorTemp: null });
  assert.deepEqual((await (await send('GET', path)).json()).lighting, body.lighting);

  // 改成按鍵調光：檔位依順序保存
  const steps = [{ name: '關', value: 0 }, { name: '低', value: 33 }, { name: '亮', value: 100 }];
  const second = await publish(revision++, { switchPointId: id.sw, dimmer: { mode: 'steps', pointId: id.dim, steps } });
  assert.equal(second.status, 200, await second.clone().text());
  assert.deepEqual((await second.json()).lighting.dimmer, { mode: 'steps', pointId: id.dim, min: null, max: null, steps });
  // 只綁狀態、其他格空
  const third = await publish(revision++, {});
  assert.deepEqual((await third.json()).lighting, { switchPointId: null, dimmer: null, colorTemp: null });

  // 操作員由畫面快照讀到同一份設定，且沒有通訊位址
  assert.equal((await send('GET', path, undefined, operator)).status, 403);
  const snapshot = await (await send('GET', `/api/screens/page:lighting:${page}/snapshot`, undefined, operator)).json();
  const monitored = snapshot.equipment.find(item => item.id === lamp);
  assert.deepEqual(monitored.lighting, { switchPointId: null, dimmer: null, colorTemp: null });
  assert.equal((await publish(revision++, { switchPointId: id.sw, dimmer: stepless })).status, 200);
  const again = await (await send('GET', `/api/screens/page:lighting:${page}/snapshot`, undefined, operator)).json();
  assert.equal(again.equipment.find(item => item.id === lamp).lighting.dimmer.pointId, id.dim);
  assert.ok(!JSON.stringify(again).includes(coil));

  // 驗證：唯讀點位當開關、開關與調光同一點位、方式與範圍、檔位
  const reject = async (lightingBody, field) => {
    const keys = await problems(await publish(revision, lightingBody));
    assert.ok(keys.includes(field), `${field} in ${keys}`);
  };
  await reject({ switchPointId: id.status }, 'lighting.switchPointId');
  await reject({ switchPointId: id.sw, dimmer: { mode: 'stepless', pointId: id.sw, min: 0, max: 100 } }, 'lighting.dimmer.pointId');
  await reject({ dimmer: { mode: 'dial', pointId: id.dim } }, 'lighting.dimmer.mode');
  await reject({ dimmer: { mode: 'stepless', pointId: id.dim, min: 50, max: 50 } }, 'lighting.dimmer.range');
  await reject({ dimmer: { mode: 'steps', pointId: id.dim, steps: [{ name: '關', value: 0 }] } }, 'lighting.dimmer.steps');
  await reject({ dimmer: { mode: 'steps', pointId: id.dim, steps: [{ name: '甲', value: 1 }, { name: '乙', value: 1 }] } },
    'lighting.dimmer.steps');
  // 色溫：無段與按鍵都可保存讀回，操作員由畫面快照讀到
  const warm = { mode: 'stepless', pointId: id.temp, min: 0, max: 100, kelvinMin: 2700, kelvinMax: 6500 };
  const lit = colorTemp => ({ switchPointId: id.sw, dimmer: stepless, colorTemp });
  const tempSteps = [{ name: '暖光', value: 0, kelvin: 2700 }, { name: '自然', value: 50, kelvin: 4000 },
    { name: '冷光', value: 100, kelvin: 6500 }];
  const keyed = await publish(revision++, lit({ mode: 'steps', pointId: id.temp, steps: tempSteps }));
  assert.equal(keyed.status, 200, await keyed.clone().text());
  assert.deepEqual((await keyed.json()).lighting.colorTemp, { mode: 'steps', pointId: id.temp, min: null, max: null,
    kelvinMin: null, kelvinMax: null, steps: tempSteps });
  const smooth = await publish(revision++, lit(warm));
  assert.equal(smooth.status, 200, await smooth.clone().text());
  assert.deepEqual((await smooth.json()).lighting.colorTemp, { ...warm, steps: [] });
  const seen = await (await send('GET', `/api/screens/page:lighting:${page}/snapshot`, undefined, operator)).json();
  assert.deepEqual(seen.equipment.find(item => item.id === lamp).lighting.colorTemp, { ...warm, steps: [] });
  console.log('PASS: lighting-functions / stepless and keyed color temperature are stored and readable by operators');

  await reject(lit({ ...warm, mode: 'dial' }), 'lighting.colorTemp.mode');
  for (const pointId of [id.sw, id.dim, id.status, crypto.randomUUID()])
    await reject(lit({ ...warm, pointId }), 'lighting.colorTemp.pointId');
  for (const range of [{ min: 100, max: 0 }, { kelvinMin: null }, { kelvinMax: 0 }])
    await reject(lit({ ...warm, ...range }), 'lighting.colorTemp.range');
  for (const wrong of [tempSteps.slice(0, 1), tempSteps.map(step => ({ ...step, value: 1 })),
    tempSteps.map(step => ({ ...step, kelvin: 0 }))])
    await reject(lit({ mode: 'steps', pointId: id.temp, steps: wrong }), 'lighting.colorTemp.steps');
  assert.deepEqual((await (await send('GET', path)).json()).lighting.colorTemp, { ...warm, steps: [] }, '被拒後保留原設定');
  console.log('PASS: lighting-functions / invalid color temperature settings are rejected');

  // 無段色溫超出寫入值範圍：拒絕且不送出
  const beyond = await send('POST', `/api/points/${id.temp}/commands`, { value: 150 });
  const answer = await beyond.text();
  assert.equal(beyond.status, 400, answer);
  assert.match(JSON.parse(answer).errors.value[0], /超出設定的範圍/);
  const { rows: [audit] } = await client.query(`SELECT "Outcome" AS outcome, "Reason" AS reason, "ExecutedAt" AS executed_at
    FROM scada_equipment_control_audit WHERE "PointId" = $1 ORDER BY "AcceptedAt" DESC LIMIT 1`, [id.temp]);
  assert.deepEqual(audit, { outcome: 'rejected', reason: 'outOfRange', executed_at: null }, answer);
  console.log('PASS: lighting-functions / color temperature outside the write range is rejected without writing');

  // 非照明設備不可設定
  const ahu = crypto.randomUUID();
  const hvacPage = (await (await send('GET', configPath)).json()).subsystems.find(item => item.id === 'hvac')?.pageIds[0];
  if (hvacPage) {
    assert.equal((await send('POST', '/api/equipment', { id: ahu, name: '非照明', subsystemId: 'hvac', pageId: hvacPage })).status, 201);
    const other = await send('PUT', '/api/equipment/' + ahu + '/points',
      { revision: 0, runPointId: null, cardRows: [], points: [], lighting: {} });
    assert.ok((await problems(other)).includes('lighting'));
    assert.equal((await send('DELETE', '/api/equipment/' + ahu)).status, 204);
  }

  // 保存失敗不改動既有設定
  assert.equal((await (await send('GET', path)).json()).lighting.dimmer.mode, 'stepless');

  // 移除調光點位後，綁定被清空
  const remaining = points.filter(point => point.id !== id.dim);
  const removed = await send('PUT', path, { revision, runPointId: id.status, cardRows: [], points: remaining,
    lighting: { switchPointId: id.sw, dimmer: { mode: 'stepless', pointId: id.dim, min: 0, max: 100 } } });
  assert.equal(removed.status, 400);
  const cleaned = await send('PUT', path, { revision, runPointId: id.status, cardRows: [], points: remaining,
    lighting: { switchPointId: id.sw, dimmer: { mode: 'stepless', pointId: null, min: 0, max: 100 } } });
  assert.equal(cleaned.status, 200, await cleaned.clone().text());
  assert.equal((await cleaned.json()).lighting.dimmer.pointId, null);

  // 設備刪除時一併移除
  assert.equal((await send('DELETE', '/api/equipment/' + lamp)).status, 204);
  assert.equal((await client.query('SELECT 1 FROM scada_equipment_lighting WHERE equipment_id = $1', [lamp])).rowCount, 0);
  assert.equal((await client.query('SELECT 1 FROM scada_equipment_dimmer_steps WHERE equipment_id = $1', [lamp])).rowCount, 0);
  assert.equal((await client.query('SELECT 1 FROM scada_equipment_color_temp_steps WHERE equipment_id = $1', [lamp])).rowCount, 0);
  console.log('PASS: lighting-functions / switch, status and dimmer slots are stored, validated and readable by operators');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'lighting-functions',
  needs: ['site-configuration'],
  order: 220,
  run: async ({ url, administrator, client }) => {
    await verifyLightingFunctions(client, url, administrator);
  },
};
