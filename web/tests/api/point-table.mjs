import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSubsystemGraphic } from './role-fixtures.mjs';
import { plugLicensedDrive } from './licensing.mjs';

// OpenSpec add-equipment-point-mapping / 匯入設備點位、點表對應與保留既有設定、點表先預覽再整批套用。
export async function verifyPointTable(database, url, administrator) {
  const send = (method, path, body, headers = {}) => fetch(url + path, {
    method,
    headers: { Cookie: administrator, 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const ok = async (response, status = 200) => {
    assert.equal(response.status, status, await response.clone().text());
    return response.status === 204 ? undefined : response.json();
  };
  const upload = async (content, name = 'points.csv') => {
    const form = new FormData();
    form.append('file', new Blob([content]), name);
    return ok(await fetch(url + '/api/equipment/point-table-imports',
      { method: 'POST', headers: { Cookie: administrator }, body: form }), 201);
  };
  const csv = (...rows) => rows.map(row => row.join(',')).join('\r\n');
  const apply = (id, headers) => send('PATCH', `/api/equipment/point-table-imports/${id}`, { status: 'applied' }, headers);
  const pointsOf = async id => ok(await send('GET', `/api/equipment/${id}/points`));
  const state = async () => (await database.query(`SELECT
    (SELECT count(*) FROM scada_equipment)::int AS equipment, (SELECT count(*) FROM scada_points)::int AS points,
    (SELECT coalesce(sum(revision), 0) FROM scada_equipment)::int AS revisions`)).rows[0];

  const graphic = await createSubsystemGraphic(database, 'hvac');
  const page = 'role-fixture-' + graphic.pageId.slice(0, 8);
  const modbus = '/api/acquisition';
  const connection = randomUUID();
  await ok(await send('POST', `${modbus}/connections`,
    { id: connection, transport: 'tcp', host: '127.0.0.1', port: 15999, timeoutMs: 100, retries: 0 }), 201);
  const module = await ok(await send('POST', `${modbus}/connections/${connection}/modules`, { name: '點表模組', unitId: 1 }), 201);
  const header = ['子系統', '頁面', '設備', '點位名稱', '模組', '位址', '資料型別', '讀寫', '實際值點位', '單位', '0 的文字', '1 的文字',
    '警報條件', '警報值', '警報文字', '警報等級'];
  const row = (equipment, name, address, ...rest) =>
    [...['空調', page, equipment, name, '點表模組', address, ...rest], ...Array(16).fill('')].slice(0, header.length);
  const ids = [];
  try {
    // 新案場點表：兩台設備、八個點位
    const table = csv(header,
      row('點表空調箱', '啟停', '00001', '', '可控制', '運轉', '', '停止', '啟動'),
      row('點表空調箱', '運轉', '10001', '', '', '', '', '停止', '運轉'),
      row('點表空調箱', '故障', '10002', '', '', '', '', '正常', '故障', '1 時', '', '', '重大'),
      row('點表空調箱', '溫度', '40001', 'float32', '', '', '°C', '', '', '高於', '30'),
      row('點表水泵', '啟停', '2', '位元', '可控制'),
      row('點表水泵', '壓力', '30001', 'uint16', '', '', 'bar'),
      row('點表水泵', '跳脫', '10011'),
      row('點表水泵', '低水位', '10012'));
    const before = await state();
    // 超過點位額度時整批拒絕，預覽就說明需要與可用的點數
    const { rows: [{ total: used }] } = await database.query(
      'SELECT count(*)::int AS total FROM scada_points WHERE enabled AND NOT is_calculated');
    const unplug = await plugLicensedDrive(url, administrator, database, used + 1);
    const exceeded = await upload('\ufeff' + table);
    assert.match(exceeded.problems[0].message, new RegExp(`點位額度不足：需要 \\d+ 點，授權 ${used + 1} 點`));
    await unplug();
    const preview = await upload('\ufeff' + table);
    assert.deepEqual(preview.problems, []);
    assert.deepEqual(preview.equipment.map(item => [item.name, item.subsystem, item.page, item.added, item.points.length]),
      [['點表空調箱', '空調', page, true, 4], ['點表水泵', '空調', page, true, 4]]);
    assert.equal(preview.newAddresses, 9, '32 位元點位佔兩個位址');
    assert.deepEqual(await state(), before, '預覽不寫入');
    assert.equal((await ok(await apply(preview.id))).status, 'applied');
    assert.equal((await apply(preview.id)).status, 409, '同一份預覽只能套用一次');

    const listed = await ok(await send('GET', '/api/equipment?subsystem=hvac'));
    const [unit, pump] = ['點表空調箱', '點表水泵'].map(name => listed.find(item => item.name === name));
    ids.push(unit.id, pump.id);
    const created = await pointsOf(unit.id);
    assert.deepEqual(created.points.map(point => point.name), ['啟停', '運轉', '故障', '溫度'], '順序與點表相同');
    const [start, run, fault, temperature] = created.points;
    assert.equal(start.writable, true);
    assert.equal(start.feedbackPointId, run.id);
    assert.deepEqual([fault.offText, fault.onText, fault.alarm.condition, fault.alarm.level, fault.alarm.text],
      ['正常', '故障', 'on', 1, '點表空調箱 故障']);
    assert.deepEqual([temperature.decode.format, temperature.unit, temperature.alarm.condition, temperature.alarm.threshold],
      ['float32', '°C', 'above', 30]);
    assert.equal((await pointsOf(pump.id)).points[0].addressId !== start.addressId, true, 'Excel 去掉開頭 0 的位址仍可辨識');
    console.log('PASS: point-table / 匯入新案場點表：預覽不寫入，套用後設備、點位與位址齊全');

    // 下載後修改再匯入：原樣匯入沒有變更；只改兩個點位時只列出這兩個
    const downloaded = await fetch(url + '/api/equipment/point-table', { headers: { Cookie: administrator } });
    assert.equal(downloaded.status, 200);
    const same = await upload(Buffer.from(await downloaded.arrayBuffer()), '點表.xlsx');
    assert.deepEqual([same.problems, same.equipment, same.newAddresses], [[], [], 0], '下載的點表原樣匯入沒有任何變更');
    const edited = csv(['設備', '點位名稱', '單位', '點位編號'],
      ['點表空調箱', '送風溫度', '', temperature.id], ['點表空調箱', '運轉', 'x', '']);
    const small = await upload(edited);
    assert.deepEqual(small.problems, []);
    assert.deepEqual(small.equipment, [{ name: '點表空調箱', subsystem: '空調', page, added: false, points: [
      { point: '運轉', added: false, changes: ['單位'] }, { point: '送風溫度', added: false, changes: ['點位名稱'] }] }]);
    await ok(await apply(small.id));
    const after = await pointsOf(unit.id);
    assert.deepEqual(after.points, created.points.map(point => point.id === temperature.id ? { ...point, name: '送風溫度' }
      : point.id === run.id ? { ...point, unit: 'x' } : point), '點位 ID 與其他設定不變');
    console.log('PASS: point-table / 下載後修改再匯入：只列出並套用改過的點位');

    // 有錯誤的列：一次列出全部原因與列號，資料不變
    const untouched = await state();
    const wrong = await upload(csv(header,
      row('點表空調箱', '運轉', '10001'),
      ['空調', page, '點表空調箱', '濕度', '沒有的模組', '40010', ...Array(10).fill('')],
      row('點表水泵', '備用', '10001'),
      row('點表水泵', '流量', '99999')));
    assert.deepEqual(wrong.equipment.length > 0 && wrong.problems.map(problem => problem.row), [3, 4, 5]);
    assert.match(wrong.problems[0].message, /沒有模組「沒有的模組」/);
    assert.match(wrong.problems[1].message, /位址已被「點表空調箱」的「運轉」使用/);
    assert.match(wrong.problems[2].message, /位址「99999」不正確/);
    assert.equal((await apply(wrong.id)).status, 404, '有錯誤的點表不可套用');
    assert.match((await upload(csv([...header, '備註'], [...row('A', 'B', '1'), 'x']))).problems[0].message, /不認得的欄位「備註」/);
    assert.match((await upload('not a workbook', 'x.xlsx')).problems[0].message, /無法讀取檔案/);
    assert.deepEqual(await state(), untouched);
    console.log('PASS: point-table / 有錯誤的列：標示列號與原因，不可套用');

    // 套用前資料已變更、設備正由他人編輯
    const stale = await upload(csv(['設備', '點位名稱', '單位'], ['點表水泵', '壓力', 'kPa']));
    const current = await pointsOf(pump.id);
    await ok(await send('PUT', `/api/equipment/${pump.id}/points`, { revision: current.revision, runPointId: null, cardRows: [],
      points: current.points.map(point => point.name === '壓力' ? { ...point, unit: 'MPa' } : point) }, { 'X-Client-Id': 'tab-1' }));
    const refused = await ok(await apply(stale.id, { 'X-Client-Id': 'tab-1' }), 409);
    assert.match(refused.detail, /請重新匯入/);
    assert.equal((await pointsOf(pump.id)).points.find(point => point.name === '壓力').unit, 'MPa');
    const again = await upload(csv(['設備', '點位名稱', '單位'], ['點表水泵', '壓力', 'kPa']));
    assert.match((await ok(await apply(again.id, { 'X-Client-Id': 'tab-2' }), 409)).detail, /你正在另一個視窗編輯點表中的設備.*接手編輯/);
    await ok(await apply(again.id, { 'X-Client-Id': 'tab-1' }));
    assert.equal((await pointsOf(pump.id)).points.find(point => point.name === '壓力').unit, 'kPa');
    console.log('PASS: point-table / 套用前資料已變更或他人編輯中：拒絕整批並說明原因');

    assert.equal((await fetch(url + '/api/equipment/point-table')).status, 401);
    const { rows: [audit] } = await database.query(
      `SELECT count(*)::int AS count FROM scada_audit_events WHERE "Operation" = 'equipment.point-table-import'`);
    assert.ok(audit.count >= 3, '套用留下操作紀錄');
    console.log('PASS: point-table / 需要點位設定權限並留下操作紀錄');
  } finally {
    for (const id of ids) await send('DELETE', `/api/equipment/${id}`, undefined, { 'X-Client-Id': 'tab-1' });
    await send('DELETE', `${modbus}/modules/${module.id}`);
    await send('DELETE', `${modbus}/connections/${connection}`);
    await graphic.remove();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'point-table',
  order: 387,
  run: async ({ url, administrator, client }) => verifyPointTable(client, url, administrator),
};
