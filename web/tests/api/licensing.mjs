import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { energyContext } from './energy-context.mjs';
import { unthrottled } from './role-fixtures.mjs';

const newKeys = () => generateKeyPairSync('rsa', {
  modulusLength: 3072,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const keys = newKeys();
export const licensePublicKey = keys.publicKey;

/** 代替隨身碟的資料夾：每個子資料夾是一支插著的隨身碟，名稱為「廠商產品,序號」。 */
export const licenseDrives = mkdtempSync(join(tmpdir(), 'scada-drives-'));
process.once('exit', () => rmSync(licenseDrives, { recursive: true, force: true }));

const tool = name => fileURLToPath(new URL('../../../tools/licensing/' + name, import.meta.url));

/** 以發證工具由申請檔簽發授權。 */
function issue(request, points, { privateKey = keys.privateKey, expiresOn } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'scada-issuer-'));
  try {
    const [requestPath, keyPath, resultPath] = ['request.json', 'key.pem', 'license.json'].map(name => join(directory, name));
    writeFileSync(requestPath, JSON.stringify(request));
    writeFileSync(keyPath, privateKey, { mode: 0o600 });
    const result = spawnSync('pwsh', ['-NoProfile', '-File', tool('Issue-License.ps1'), '-RequestFile', requestPath,
      '-PrivateKeyFile', keyPath, '-PointLimit', String(points), '-OutputFile', resultPath,
      ...(expiresOn ? ['-ExpiresOn', expiresOn] : [])], { encoding: 'utf8', windowsHide: true });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(readFileSync(resultPath, 'utf8'));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** 插上一支已授權的隨身碟；回傳拔除並清掉授權的函式。 */
export async function plugLicensedDrive(url, cookie, client, points) {
  const name = 'VID_0930&PID_6545,60A44C3FACC5';
  const folder = join(licenseDrives, name);
  const status = async () => (await fetch(url + '/api/licensing/status', { headers: { Cookie: cookie } })).json();
  mkdirSync(folder);
  const { drives: [{ id }] } = await status();
  writeFileSync(join(folder, 'scada-license.json'), JSON.stringify(issue({ version: 2, driveId: id }, points)));
  assert.equal((await status()).pointLimit, points);
  return async () => {
    rmSync(folder, { recursive: true, force: true });
    await client.query('DELETE FROM scada_offline_license');
    await status();
  };
}

// 規格 access-and-licensing：離線 USB 授權、授權隨身碟移除、授權期限、點位額度。
async function verifyLicensing(url, cookie, client) {
  const send = (method, path, body, session = cookie) => fetch(url + path, {
    method, headers: { Cookie: session, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const ok = async (response, expected = 200) => {
    assert.equal(response.status, expected, await response.clone().text());
    return response.json();
  };
  const status = async () => ok(await send('GET', '/api/licensing/status'));
  const upload = (document, session) => send('PUT', '/api/licensing/license', document, session);
  const refused = async (document, reason) => {
    const { errors } = await ok(await upload(document), 400);
    assert.match(errors[''][0], reason);
  };
  const plug = name => mkdirSync(join(licenseDrives, name));
  const pull = name => rmSync(join(licenseDrives, name), { recursive: true, force: true });
  const place = (name, document) => writeFileSync(join(licenseDrives, name, 'scada-license.json'), JSON.stringify(document));
  const [customer, other] = ['VID_0781&PID_5581,4C530001230101', 'VID_0951&PID_1666,E0D55EA574AF'];
  const missing = (hours) => client.query(`UPDATE scada_offline_license
    SET last_present_at = now() - make_interval(hours => $1), missing_seconds = $1 * 3600`, [hours]);
  const used = async () => (await client.query(
    'SELECT count(*)::int AS total FROM scada_points WHERE enabled AND NOT is_calculated')).rows[0].total;
  const { rows: versions } = await client.query('SELECT id FROM scada_config_versions');
  const { rows: [device] } = await client.query(
    `INSERT INTO scada_devices (category_code, name, protocol) VALUES ('hvac', 'LIC-1', 'modbus') RETURNING id`);
  const { rows } = await client.query(`INSERT INTO scada_points (device_id, name, enabled)
    SELECT $1, 'LIC ' || value, false FROM generate_series(1, 3) AS value RETURNING id`, [device.id]);
  const points = rows.map(row => row.id);
  await client.query(`INSERT INTO scada_modbus_points (point_id, area, address)
    SELECT id, 'holdingRegister', ordinal - 1 FROM unnest($1::uuid[]) WITH ORDINALITY AS item(id, ordinal)`, [points]);
  const context = await energyContext(client, url, cookie);
  const equipment = await context.addEquipment('LIC 設備');
  /** 設備改為只使用這些位址：使用的位址會啟用，不再使用的改回不啟用。 */
  const use = async addresses => {
    const path = `/api/equipment/${equipment}/points`;
    const { revision } = await ok(await send('GET', path));
    return send('PUT', path, { revision, runPointId: null, cardRows: [], points: addresses.map((addressId, index) =>
      ({ id: randomUUID(), name: `LIC ${index + 1}`, addressId, decode: { mode: 'registers', format: 'uint16' } })) });
  };
  try {
    // 沒有授權：不限制點數；沒有序號的隨身碟不能申請
    plug('VID_0781&PID_5581,6&2A1B3C4D&0&2');
    const none = await status();
    assert.deepEqual([none.pointLimit, none.drives.map(drive => drive.id)], [null, [null]]);
    pull('VID_0781&PID_5581,6&2A1B3C4D&0&2');
    assert.equal((await use(points)).status, 200);
    assert.equal((await use([])).status, 200);
    const base = await used();
    assert.equal((await status()).usedPoints, base);
    console.log('PASS: access-and-licensing / 沒有授權時不限制可啟用的點數');

    plug(customer);
    const [{ id: driveId }] = (await status()).drives;
    const identity = spawnSync('pwsh', ['-NoProfile', '-Command',
      `Import-Module '${tool('ScadaLicensing.psm1')}'; Get-DriveIdentity 'USB\\${customer.replace(',', '\\')}'`],
    { encoding: 'utf8', windowsHide: true });
    assert.equal(identity.stdout.trim(), driveId, '發證工具與伺服器算出的識別碼要相同');
    const request = await ok(await send('GET', '/api/licensing/request?driveId=' + driveId));
    assert.deepEqual(request, { version: 2, driveId });
    assert.equal((await send('GET', '/api/licensing/request?driveId=' + 'a'.repeat(64))).status, 404);

    // 插上放有授權檔的隨身碟就啟用，不需匯入
    const first = issue(request, base + 1);
    place(customer, first);
    const active = await status();
    assert.deepEqual([active.pointLimit, active.expiresOn, active.drivePresent, active.driveId], [base + 1, null, true, driveId]);
    console.log('PASS: access-and-licensing / 插上即可使用');

    assert.equal((await upload(first, '')).status, 401);
    await refused({ ...first, signature: Buffer.alloc(384).toString('base64') }, /簽章或內容不正確/);
    await refused(issue(request, 900, { privateKey: newKeys().privateKey }), /簽章或內容不正確/);
    await refused(issue({ ...request, driveId: 'b'.repeat(64) }, 900), /不屬於目前插著的隨身碟/);
    assert.equal((await status()).pointLimit, base + 1);
    console.log('PASS: access-and-licensing / 離線驗證授權');

    // 額度：整批拒絕，不部分啟用；設備點位本身不計，只計使用的位址
    const over = await ok(await use(points), 400);
    assert.match(JSON.stringify(over), new RegExp(`需要 ${base + 3} 點，授權 ${base + 1} 點`));
    assert.equal(await used(), base);
    assert.equal((await use(points.slice(0, 1))).status, 200);
    assert.equal(await used(), base + 1);
    console.log('PASS: access-and-licensing / 點位額度驗收');

    // 增加點數：匯入同一支隨身碟較新的授權；隨身碟內的舊檔不會蓋回
    const increased = await ok(await upload(issue(request, base + 3)));
    assert.equal(increased.pointLimit, base + 3);
    assert.equal((await status()).pointLimit, base + 3);
    await refused(first, /比這個授權檔新/);
    console.log('PASS: access-and-licensing / 增加點數');

    // 套用設定版本超過額度時整份拒絕
    assert.equal((await use(points)).status, 200);
    const version = await ok(await send('POST', '/api/config/versions', { name: '額度', note: null }), 201);
    assert.equal((await use([])).status, 200);
    await ok(await upload(issue(request, base + 2)));
    const count = async () => (await client.query('SELECT count(*)::int AS total FROM scada_config_versions')).rows[0].total;
    const before = await count();
    const denied = await ok(await send('POST', '/api/config/restorations', { versionId: version.id }), 409);
    assert.match(JSON.stringify(denied), new RegExp(`需要 ${base + 3} 點，授權 ${base + 2} 點`));
    assert.deepEqual([await used(), await count()], [base, before]);
    console.log('PASS: access-and-licensing / 匯入的專案檔超過額度');

    // 移除：72 小時內維持授權，插回後取消；換一支不算
    renameSync(join(licenseDrives, customer), join(licenseDrives, other));
    await missing(10);
    const loose = await status();
    assert.deepEqual([loose.pointLimit, loose.drivePresent, loose.foreignLicense], [base + 2, false, true]);
    assert.ok(Math.abs(loose.graceSeconds - 62 * 3600) < 60, String(loose.graceSeconds));
    renameSync(join(licenseDrives, other), join(licenseDrives, customer));
    const back = await status();
    assert.deepEqual([back.drivePresent, back.graceSeconds], [true, 72 * 3600]);
    pull(customer);
    await missing(73);
    assert.equal((await status()).pointLimit, null);
    assert.equal((await use(points)).status, 200);
    assert.equal((await use([])).status, 200);
    console.log('PASS: access-and-licensing / 接觸不良、超過 72 小時、授權檔複製到另一支隨身碟');

    // 期限：到期後不能啟用新點位，已啟用的保留；調回時間仍為到期
    plug(customer);
    const day = offset => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const expiring = await ok(await upload(issue(request, base + 3, { expiresOn: day(5) })));
    assert.deepEqual([expiring.expiresOn, expiring.expired], [day(5), false]);
    assert.equal((await use(points.slice(0, 1))).status, 200);
    await client.query(`UPDATE scada_offline_license SET latest_at = now() + interval '7 days'`);
    assert.equal((await status()).expired, true);
    assert.match(JSON.stringify(await ok(await use(points), 400)), /已於 .* 到期/);
    assert.equal(await used(), base + 1);
    assert.equal((await use([])).status, 200);
    console.log('PASS: access-and-licensing / 授權到期、調回電腦時間');
  } finally {
    for (const name of [customer, other]) pull(name);
    await client.query('DELETE FROM scada_offline_license');
    await context.cleanup();
    await client.query('DELETE FROM scada_modbus_points WHERE point_id = ANY($1::uuid[])', [points]);
    await client.query('DELETE FROM scada_points WHERE device_id = $1', [device.id]);
    await client.query('DELETE FROM scada_devices WHERE id = $1', [device.id]);
    await client.query('DELETE FROM scada_config_versions WHERE NOT id = ANY($1::uuid[])', [versions.map(item => item.id)]);
    await status();
  }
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
  run: ({ url, administrator, client }) => verifyLicensing(url, administrator, client),
}, {
  name: 'licensing-access',
  order: 9520, // 排在最後：登入次數每分鐘有限，避免占用其他情境
  run: async ({ url, administrator, client }) => {
    await verifyEngineerOnly(url, administrator, client);
  },
}];
