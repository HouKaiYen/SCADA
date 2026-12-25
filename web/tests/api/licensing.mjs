import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unthrottled } from './role-fixtures.mjs';

const keys = generateKeyPairSync('rsa', {
  modulusLength: 3072,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
export const licensePublicKey = keys.publicKey;

function issue(request, points, privateKey = keys.privateKey) {
  const directory = mkdtempSync(join(tmpdir(), 'scada-issuer-'));
  try {
    const requestPath = join(directory, 'request.json');
    const keyPath = join(directory, 'key.pem');
    const resultPath = join(directory, 'license.json');
    writeFileSync(requestPath, JSON.stringify(request));
    writeFileSync(keyPath, privateKey, { mode: 0o600 });
    const result = spawnSync('pwsh', [
      '-NoProfile', '-File', fileURLToPath(new URL('../../../tools/licensing/Issue-License.ps1', import.meta.url)),
      '-RequestFile', requestPath, '-PrivateKeyFile', keyPath, '-PointLimit', String(points), '-OutputFile', resultPath,
    ], { encoding: 'utf8', windowsHide: true });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(readFileSync(resultPath, 'utf8'));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

// OpenSpec access-and-licensing / 離線綁機授權驗收、離線驗證授權.
export async function verifyLicensing(url, cookie) {
  const endpoint = url + '/api/licensing/';
  const request = await fetch(endpoint + 'request', { headers: { Cookie: cookie } });
  assert.equal(request.status, 200);
  const target = await request.json();

  async function upload(document, session = cookie) {
    return fetch(endpoint + 'license', {
      method: 'PUT',
      headers: { Cookie: session, 'Content-Type': 'application/json' },
      body: JSON.stringify(document),
    });
  }

  const original = issue({ ...target, hostId: randomBytes(32).toString('hex') }, 10);
  assert.equal((await upload(original)).status, 400);
  const reissued = issue(target, 10);
  assert.equal((await upload(reissued, '')).status, 401);
  assert.equal((await upload(reissued)).status, 200);
  const removed = await fetch(endpoint + 'import', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(reissued),
  });
  assert.ok([404, 405].includes(removed.status), `舊匯入路徑應已移除，實際 ${removed.status}`);

  const invalidSignature = { ...reissued, signature: Buffer.alloc(384).toString('base64') };
  assert.equal((await upload(invalidSignature)).status, 400);
  const status = await fetch(endpoint + 'status', { headers: { Cookie: cookie } });
  assert.equal((await status.json()).pointLimit, 10);
  const increased = await upload(issue(target, 20));
  assert.equal(increased.status, 200);
  assert.equal((await increased.json()).pointLimit, 20);
  console.log('PASS: access-and-licensing / 離線綁機授權驗收、離線驗證授權');
}

// OpenSpec license-page / 只限工程設定權限：其他帳號直接呼叫 API 時被拒絕並記錄稽核.
async function verifyEngineerOnly(url, cookie, database) {
  const document = {};
  const account = { username: 'licensing-manager', password: crypto.randomUUID() };
  const post = (path, body, headers = {}) => fetch(url + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  assert.equal((await post('/api/accounts', { ...account, role: 'administrator' }, { Cookie: cookie })).status, 201);
  const login = await unthrottled(() => post('/api/sessions', account));
  assert.equal(login.status, 204);
  const session = login.headers.get('set-cookie').split(';')[0];
  const call = (path, init = {}) => fetch(url + '/api/licensing/' + path, {
    ...init, headers: { Cookie: session, 'Content-Type': 'application/json' },
  });
  assert.equal((await call('request')).status, 403);
  assert.equal((await call('status')).status, 403);
  assert.equal((await call('license', { method: 'PUT', body: JSON.stringify(document) })).status, 403);
  const audited = async () => (await database.query(
    'SELECT "Operation", "StatusCode" FROM scada_audit_events WHERE "Actor" = $1 AND "Operation" LIKE $2 ORDER BY "Operation"',
    [account.username, 'licensing.%'])).rows.map((row) => [row.Operation, row.StatusCode]);
  assert.deepEqual(await audited(), [['licensing.import', 403], ['licensing.read', 403], ['licensing.read', 403]]);
  // 工程人員正常查閱不寫稽核
  const before = await database.query('SELECT count(*) FROM scada_audit_events WHERE "Operation" = $1', ['licensing.read']);
  assert.equal((await fetch(url + '/api/licensing/status', { headers: { Cookie: cookie } })).status, 200);
  const after = await database.query('SELECT count(*) FROM scada_audit_events WHERE "Operation" = $1', ['licensing.read']);
  assert.equal(after.rows[0].count, before.rows[0].count);
  console.log('PASS: license-page / 只限工程設定權限');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = [{
  name: 'licensing',
  order: 30,
  run: async ({ url, administrator }) => {
    await verifyLicensing(url, administrator);
  },
}, {
  name: 'licensing-access',
  order: 9520, // 排在最後：登入次數每分鐘有限，避免占用其他情境
  run: async ({ url, administrator, client }) => {
    await verifyEngineerOnly(url, administrator, client);
  },
}];
