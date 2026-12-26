// 紀錄匯出：POST /api/exports 在產生檔案前留下操作紀錄。
import assert from 'node:assert/strict';
import { unthrottled } from './role-fixtures.mjs';

async function run({ url, administrator, client: database }) {
  const api = (path, cookie = administrator, method = 'GET', body) => fetch(url + path, {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const send = (body, cookie) => api('/api/exports', cookie, 'POST', body);
  const audits = async () => (await (await api(
    '/api/audit?category=config&operation=record.export&limit=200')).json());
  const valid = { content: 'alarm-history', format: 'xlsx', rows: 350 };

  assert.equal((await send(valid)).status, 204);
  const [entry] = await audits();
  assert.deepEqual([entry.operation, entry.target, entry.targetName, entry.outcome],
    ['record.export', 'alarm-history', '警報歷史、Excel、350 筆', '204']);
  console.log('PASS: record-export / 匯出留下內容、格式與筆數');

  const before = (await audits()).length;
  for (const body of [
    { ...valid, content: 'accounts' }, { ...valid, content: '警報歷史' }, { ...valid, format: 'pdf' },
    { ...valid, format: 'XLSX' }, { ...valid, rows: 0 }, { ...valid, rows: 100001 }, { ...valid, rows: 1.5 },
    { ...valid, rows: '3' }, { content: 'alarm-history', format: 'csv' }, { format: 'csv', rows: 1 }, {},
  ]) assert.equal((await send(body)).status, 400, JSON.stringify(body));
  assert.equal((await audits()).length, before);
  assert.equal((await send({ ...valid, rows: 100000, format: 'json' })).status, 204);
  console.log('PASS: record-export / 內容、格式與筆數不符時拒絕且不記成匯出');

  assert.equal((await send(valid, '')).status, 401);
  const account = { username: 'record-export-operator', password: 'RecordExportOnly2026!' };
  assert.equal((await api('/api/accounts', administrator, 'POST', { ...account, role: 'operator' })).status, 201);
  const login = await unthrottled(() => api('/api/sessions', '', 'POST', account));
  assert.equal(login.status, 204);
  const operator = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await send({ content: 'operation-log', format: 'csv', rows: 1 }, operator)).status, 204);
  for (const content of ['login-records', 'config-records']) {
    assert.equal((await send({ content, format: 'csv', rows: 1 }, operator)).status, 403, content);
    assert.equal((await send({ content, format: 'csv', rows: 1 })).status, 204, content);
  }
  console.log('PASS: record-export / 未登入不能匯出，登入與設定變更只有工程人員能匯出');

  // 記錄寫不進資料庫時回報失敗，畫面就不會產生檔案
  await database.query(`ALTER TABLE scada_audit_events
    ADD CONSTRAINT record_export_blocked CHECK ("Operation" <> 'record.export') NOT VALID`);
  try {
    assert.equal((await send(valid)).status, 503);
  } finally {
    await database.query('ALTER TABLE scada_audit_events DROP CONSTRAINT record_export_blocked');
  }
  console.log('PASS: record-export / 無法記錄時回報失敗');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = { name: 'record-export', order: 9560, run };
