import assert from 'node:assert/strict';

// 規格 reliability-analysis：依設備指定運轉與過載點位、累計結果、點位移除後提示重新選擇。
export async function verifyEquipmentReliability(client, url, administrator) {
  const send = (method, path, body, cookie = administrator) => fetch(url + path, {
    method,
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const read = async (path) => {
    const response = await send('GET', path);
    assert.equal(response.status, 200, path);
    return response.json();
  };

  const configuration = await read('/api/site/configuration');
  const page = crypto.randomUUID();
  const subsystems = configuration.subsystems.filter((item) => item.enabled || item.pageIds.length > 0);
  const hvac = subsystems.find((item) => item.id === 'hvac');
  assert.equal((await send('PUT', '/api/site/configuration', {
    revision: configuration.revision,
    pages: [...configuration.pages, { id: page, name: '可靠度頁' }],
    subsystems: [...subsystems.filter((item) => item.id !== 'hvac'),
      { id: 'hvac', enabled: true, pageIds: [...(hvac?.pageIds ?? []), page] }],
  })).status, 200);

  const { rows: [device] } = await client.query(`
    INSERT INTO scada_devices (category_code, name, protocol)
    VALUES ('hvac', 'Reliability equipment simulator', 'simulation') RETURNING id`);
  const equipmentPoint = (key, addressId, writable = false) => ({
    id: crypto.randomUUID(), name: key, addressId, writable, decode: { mode: 'direct' }, offText: '否', onText: '是',
  });
  const rawPoint = async (key, writable = false) => {
    const address = crypto.randomUUID();
    const { rows: [source] } = await client.query(`
      WITH new_point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
      INSERT INTO scada_point_bindings (point_id, address) SELECT id, $3 FROM new_point RETURNING point_id`,
    [device.id, 'reliability-' + address, address]);
    assert.equal((await send('PUT', '/api/simulator/' + address, { value: 0 })).status, 204);
    return equipmentPoint(key, source.point_id, writable);
  };
  const point = {};
  for (const [key, writable] of [['run', false], ['trip', false], ['command', true], ['other', false]]) {
    point[key] = await rawPoint(key, writable);
  }
  const createEquipment = async (name, points) => {
    const id = crypto.randomUUID();
    assert.equal((await send('POST', '/api/equipment',
      { id, name, subsystemId: 'hvac', pageId: page })).status, 201);
    const published = await send('PUT', `/api/equipment/${id}/points`,
      { revision: 0, runPointId: null, cardRows: [], points });
    assert.equal(published.status, 200, await published.clone().text());
    return { id, revision: (await published.json()).revision };
  };
  const equipment = await createEquipment('可靠度冰水主機', [point.run, point.trip, point.command]);
  const other = await createEquipment('可靠度另一台', [point.other]);

  const path = `/api/reliability/equipment/${equipment.id}/binding`;
  const signal = (operating, fault, faultValue = 1) => ({
    operatingPointId: operating.id, operatingValue: 1, faultPointId: fault.id, faultValue,
  });
  const listed = async (id) => (await read('/api/reliability/equipment')).find((item) => item.equipmentId === id);
  const result = async (id) => (await read('/api/reliability/reports')).find((item) => item.equipmentId === id);

  assert.equal(await listed(equipment.id), undefined);
  const anonymous = await fetch(url + '/api/reliability/reports');
  assert.equal(anonymous.status, 401);
  const viewer = { username: 'reliability-viewer', password: 'ReliabilityViewer2026!' };
  assert.equal((await send('POST', '/api/accounts', { ...viewer, role: 'viewer' })).status, 201);
  const session = await fetch(url + '/api/sessions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(viewer),
  });
  assert.equal(session.status, 204);
  const cookie = session.headers.get('set-cookie').split(';')[0];
  for (const [method, target] of [['GET', '/api/reliability/reports'], ['GET', '/api/reliability/equipment'],
    ['PUT', path], ['DELETE', path]]) {
    assert.equal((await send(method, target, method === 'PUT' ? signal(point.run, point.trip) : undefined, cookie)).status,
      403, `${method} ${target} 僅限工程人員`);
  }

  for (const [body, reason] of [
    [signal(point.run, point.run), '運轉與過載不可是同一點位同一值'],
    [signal(point.run, point.other), '不可使用其他設備的點位'],
    [signal(point.run, point.command), '不可使用可寫入的點位'],
  ]) {
    assert.equal((await send('PUT', path, body)).status, 400, reason);
  }
  assert.equal((await send('PUT', path, signal(point.run, point.run, 0))).status, 200, '同一點位不同值可分別代表兩者');

  const saved = await send('PUT', path, signal(point.run, point.trip));
  assert.equal(saved.status, 200);
  const binding = await saved.json();
  assert.equal(binding.equipmentId, equipment.id);
  assert.equal(binding.validForSeconds, 600);
  assert.equal(binding.needsReselection, false);
  const again = await (await send('PUT', path, signal(point.run, point.trip))).json();
  assert.equal(again.effectiveAt, binding.effectiveAt, '內容相同不新增版本');
  assert.deepEqual(await listed(equipment.id), again);
  // 同一通訊裝置上的另一台設備各自保存
  assert.equal((await send('PUT', `/api/reliability/equipment/${other.id}/binding`,
    { ...signal(point.other, point.other, 0) })).status, 200);
  assert.equal((await listed(equipment.id)).operatingPointId, point.run.id);
  assert.equal((await send('GET', '/api/reliability/devices')).status, 404, '沒有以通訊裝置為單位的路徑');

  // 以固定的過去時段核對累計：運轉 1 小時、過載 1 小時，之後通訊中斷到現在
  const start = Date.parse('2021-01-01T00:00:00Z');
  const at = (hours) => new Date(start + hours * 3_600_000).toISOString();
  await client.query(`DELETE FROM scada_reliability_bindings WHERE operating_point_id = $1 AND fault_point_id <> $2`,
    [point.run.id, point.trip.id]);
  await client.query('UPDATE scada_reliability_bindings SET effective_at = $2, valid_for_seconds = 86400 WHERE operating_point_id = $1',
    [point.run.id, at(0)]);
  const sample = (target, hours, value) => client.query(
    'INSERT INTO scada_point_samples (point_id, sampled_at, value, quality) VALUES ($1, $2, $3, $4)',
    [target.id, at(hours), value, value === null ? 'communicationLost' : 'good']);
  await sample(point.run, 0, 1);
  await sample(point.trip, 0, 0);
  await sample(point.trip, 1, 1);
  await sample(point.run, 2, null);
  await sample(point.trip, 2, null);

  const totals = await result(equipment.id);
  assert.equal(totals.operatingSeconds, 3600);
  assert.equal(totals.overloadSeconds, 3600);
  assert.ok(totals.offlineSeconds > 365 * 86_400);
  assert.equal(totals.percent, 50);
  assert.equal(totals.hasAccumulatedTime, true);
  assert.equal(totals.needsReselection, false);
  const detail = await read(`/api/reliability/equipment/${equipment.id}/report?`
    + new URLSearchParams({ from: at(0), to: at(3) }));
  assert.equal(detail.offlineSeconds, 3600);
  assert.equal(detail.intervals.at(-1).state, 'missing');

  // 報表的運轉時數與可靠度分析的同一期間相同
  const day = new Date(at(0)).toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
  const report = await read(`/api/reports/day/${day}?include=equipment`);
  const midnight = Date.parse(`${day}T00:00:00+08:00`);
  const sameDay = await read(`/api/reliability/equipment/${equipment.id}/report?`
    + new URLSearchParams({ from: new Date(midnight).toISOString(), to: new Date(midnight + 86_400_000).toISOString() }));
  const runtime = report.equipment.find((item) => item.id === equipment.id);
  assert.deepEqual([runtime.operatingSeconds, runtime.overloadSeconds], [sameDay.operatingSeconds, sameDay.overloadSeconds]);
  assert.ok(Math.abs(runtime.offlineSeconds - sameDay.offlineSeconds) < 1, '離線時數相同');

  // 只移除過載點位：運轉點位維持原選擇，要求重新選擇過載點位，且不顯示結果
  const removed = await send('PUT', `/api/equipment/${equipment.id}/points`,
    { revision: equipment.revision, runPointId: null, cardRows: [], points: [point.run, point.command] });
  assert.equal(removed.status, 200, await removed.clone().text());
  const stale = await listed(equipment.id);
  assert.equal(stale.needsReselection, true);
  assert.equal(stale.operatingPointId, point.run.id);
  assert.equal(stale.operatingValue, 1);
  assert.equal(stale.faultPointId, null);
  assert.equal(stale.faultValue, null);
  const hidden = await result(equipment.id);
  assert.equal(hidden.needsReselection, true);
  assert.equal(hidden.percent, null);
  assert.equal(hidden.operatingSeconds, null);

  // 重新選擇後，等待重新選擇的期間不計入任何時數
  await client.query(
    'UPDATE scada_reliability_bindings SET effective_at = $2, valid_for_seconds = 86400 WHERE operating_point_id = $1',
    [point.run.id, at(0)]);
  assert.equal((await send('PUT', path, signal(point.run, point.run, 0))).status, 200);
  const waiting = await read(`/api/reliability/equipment/${equipment.id}/report?`
    + new URLSearchParams({ from: at(0), to: at(3) }));
  assert.equal(waiting.operatingSeconds, 0);
  assert.equal(waiting.overloadSeconds, 0);
  assert.equal(waiting.offlineSeconds, 0);

  assert.equal((await send('DELETE', path)).status, 204);
  assert.equal(await listed(equipment.id), undefined);
  assert.equal(await result(equipment.id), undefined);
  assert.equal((await send('DELETE', path)).status, 404);

  await verifyBothPointsRemoved({ send, listed, result, createEquipment, rawPoint });
  await verifyModuleReplaced({ client, send, listed, createEquipment, equipmentPoint });

  // 刪除設備時一併移除其設定
  assert.equal((await send('DELETE', '/api/equipment/' + other.id)).status, 204);
  assert.equal(await listed(other.id), undefined);
  console.log('PASS: reliability-analysis / equipment bindings, accumulated results and point removal');
}

// 規格情境「同時移除兩個點位」：設定仍在，兩個點位都要重新選擇。
async function verifyBothPointsRemoved({ send, listed, result, createEquipment, rawPoint }) {
  const run = await rawPoint('run');
  const trip = await rawPoint('trip');
  const equipment = await createEquipment('可靠度雙點移除', [run, trip]);
  assert.equal((await send('PUT', `/api/reliability/equipment/${equipment.id}/binding`,
    { operatingPointId: run.id, operatingValue: 1, faultPointId: trip.id, faultValue: 1 })).status, 200);
  const removed = await send('PUT', `/api/equipment/${equipment.id}/points`,
    { revision: equipment.revision, runPointId: null, cardRows: [], points: [] });
  assert.equal(removed.status, 200, await removed.clone().text());
  const stale = await listed(equipment.id);
  assert.ok(stale, '兩個點位同時移除後設備仍列在可靠度設定中');
  assert.deepEqual([stale.operatingPointId, stale.faultPointId, stale.needsReselection], [null, null, true]);
  const hidden = await result(equipment.id);
  assert.deepEqual([hidden.needsReselection, hidden.operatingSeconds, hidden.percent], [true, null, null]);
  assert.equal((await send('DELETE', '/api/equipment/' + equipment.id)).status, 204);
  assert.equal(await listed(equipment.id), undefined);
}

// 規格情境「點位改接其他通訊模組」：刪除原本的模組不影響設定。
async function verifyModuleReplaced({ client, send, listed, createEquipment, equipmentPoint }) {
  const { rows: [link] } = await client.query(`
    INSERT INTO scada_modbus_connections (id, transport, host, port, timeout_ms, retries)
    VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', 2, 100, 0) RETURNING id`);
  const modules = [];
  for (const unit of [1, 2]) {
    const { rows: [module] } = await client.query(`
      WITH device AS (
        INSERT INTO scada_devices (category_code, name, protocol)
        VALUES ('communication-module', $3, 'modbus') RETURNING id
      )
      INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id)
      SELECT id, $1, 'tcp', $2 FROM device RETURNING device_id AS id`, [link.id, unit, `可靠度模組 ${unit}`]);
    modules.push(module.id);
  }
  const addressOf = async (module) => {
    const added = await send('POST', `/api/acquisition/modules/${module}/addresses`, { from: '10001', to: '10001' });
    assert.ok(added.ok, await added.clone().text());
    const { rows: [source] } = await client.query(
      'SELECT id FROM scada_points WHERE device_id = $1 AND NOT is_calculated', [module]);
    return source.id;
  };
  const before = equipmentPoint('run', await addressOf(modules[0]));
  const equipment = await createEquipment('可靠度換模組', [before]);
  const path = `/api/reliability/equipment/${equipment.id}/binding`;
  const binding = await send('PUT', path,
    { operatingPointId: before.id, operatingValue: 1, faultPointId: before.id, faultValue: 0 });
  assert.equal(binding.status, 200);
  const saved = await binding.json();

  const after = await addressOf(modules[1]);
  const moved = await send('PUT', `/api/equipment/${equipment.id}/points`, {
    revision: equipment.revision, runPointId: null, cardRows: [],
    points: [{ ...before, addressId: after }],
  });
  assert.equal(moved.status, 200, await moved.clone().text());
  const deleted = await send('DELETE', `/api/acquisition/modules/${modules[0]}`);
  assert.equal(deleted.status, 204, await deleted.clone().text());
  assert.deepEqual(await listed(equipment.id), saved);

  assert.equal((await send('DELETE', '/api/equipment/' + equipment.id)).status, 204);
  assert.equal((await send('DELETE', `/api/acquisition/modules/${modules[1]}`)).status, 204);
  assert.equal((await send('DELETE', `/api/acquisition/connections/${link.id}`)).status, 204);
}
