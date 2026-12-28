import assert from 'node:assert/strict';
import { createDecipheriv, createHash, pbkdf2Sync } from 'node:crypto';
import { energyContext } from './energy-context.mjs';
import { readZip, writeZip } from './zip.mjs';

const entry = 'camera-passwords.json';

/** 依專案檔格式解開攝影機密碼。 */
function reveal(entries, password) {
  const { salt, nonce, tag, data } = JSON.parse(entries.get(entry));
  const bytes = text => Buffer.from(text, 'base64');
  const key = pbkdf2Sync(password, bytes(salt), 600_000, 32, 'sha256');
  const cipher = createDecipheriv('aes-256-gcm', key, bytes(nonce));
  cipher.setAAD(createHash('sha256').update(entries.get('content.json')).digest());
  cipher.setAuthTag(bytes(tag));
  return JSON.parse(Buffer.concat([cipher.update(bytes(data)), cipher.final()]));
}

// 規格 config-versions：專案檔以專案檔密碼加密帶出攝影機密碼。
async function verifyProjectFilePasswords(client, url, administrator) {
  const { send, status, ok, read, createUser, enableSubsystem, cleanup } =
    await energyContext(client, url, administrator);
  const versions = '/api/config/versions';
  const page = crypto.randomUUID();
  const lift = crypto.randomUUID();
  const camera = crypto.randomUUID();
  const { rows: earlier } = await client.query('SELECT id FROM scada_config_versions');
  const save = async name => ok(await send('POST', versions, { name, note: null }), 201);
  const exportFile = (id, password, cookie) => send('POST', `${versions}/${id}/file-exports`, { password }, cookie);
  const exported = async (id, password) =>
    Buffer.from(await (await status(200, await exportFile(id, password))).arrayBuffer());
  const importFile = (bytes, fields = {}) => {
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: 'application/zip' }), '案場.zip');
    for (const [name, value] of Object.entries(fields)) form.append(name, value);
    return fetch(url + '/api/config/version-imports', { method: 'POST', headers: { Cookie: administrator }, body: form });
  };
  const restore = async id => ok(await send('POST', '/api/config/restorations', { versionId: id }));
  try {
    await enableSubsystem('surveillance');
    await enableSubsystem('elevator');
    await client.query(`INSERT INTO scada_site_pages (id, name, sort_order) VALUES ($1, 'PF 1F', 901)`, [page]);
    await client.query(`INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ('surveillance', $1), ('elevator', $1)`, [page]);
    await status(201, await send('POST', '/api/equipment', { id: lift, name: 'PF 電梯', subsystemId: 'elevator', pageId: page }));
    const source = password => ({ url: 'rtsp://192.168.1.10/s2', username: 'admin', password });
    const putCamera = async password => ok(await send('PUT', `/api/cameras/${camera}`,
      { revision: 0, pageId: page, name: '大廳', x: 50, y: 40, bearing: 90, fieldOfView: 70, source: source(password) }));
    await putCamera('secret-大廳');
    await ok(await send('PUT', `/api/elevator-cameras/${lift}`, { revision: 0, source: source('secret-lift') }));
    const saved = await save('含攝影機密碼');
    const expected = { [`scada_cameras:${camera}`]: 'secret-大廳', [`scada_elevator_cameras:${lift}`]: 'secret-lift' };
    const password = '案場-2026-pass';

    // 沒有設定密碼的下載不含攝影機密碼；設定的密碼過短時不匯出
    const plain = Buffer.from(await (await status(200, await send('GET', `${versions}/${saved.id}/file`))).arrayBuffer());
    assert.equal(readZip(plain).has(entry), false);
    assert.ok((await ok(await exportFile(saved.id, 'short12'), 400)).errors.password);
    const operator = await createUser('pf-operator', []);
    await status(403, await exportFile(saved.id, password, operator));
    await status(404, await exportFile(crypto.randomUUID(), password));

    const file = await exported(saved.id, password);
    const entries = readZip(file);
    for (const [name, value] of entries)
      assert.ok(!/secret-|案場-2026-pass/.test(value.toString()), `${name} 不可有明碼`);
    const found = reveal(entries, password);
    for (const [key, value] of Object.entries(expected)) assert.equal(found[key], value);
    console.log('PASS: config-versions / 專案檔以密碼加密帶出攝影機密碼，直接打開看不到');

    // 換主機：攝影機原本不存在，匯入並套用後不需重新輸入密碼
    await status(204, await send('DELETE', `/api/cameras/${camera}?revision=1`));
    await client.query('DELETE FROM scada_elevator_cameras WHERE equipment_id = $1', [lift]);
    for (const fields of [{}, { password: 'wrong-password' }]) {
      const { errors } = await ok(await importFile(file, fields), 400);
      assert.deepEqual(Object.keys(errors), ['password']);
    }
    const tampered = new Map(entries);
    const parts = JSON.parse(entries.get(entry));
    tampered.set(entry, Buffer.from(JSON.stringify({ ...parts, tag: Buffer.alloc(16).toString('base64') })));
    assert.ok((await ok(await importFile(writeZip(tampered), { password }), 400)).errors.password);
    const count = async () => (await read(versions)).length;
    const before = await count();
    const imported = await ok(await importFile(file, { password }), 201);
    assert.equal(await count(), before + 1);
    await restore(imported.id);
    const again = reveal(readZip(await exported((await save('還原後')).id, password)), password);
    for (const [key, value] of Object.entries(expected)) assert.equal(again[key], value);
    console.log('PASS: config-versions / 匯入時輸入相同密碼，套用後攝影機不需重新輸入密碼');

    // 忘記密碼：可不帶攝影機密碼匯入其他設定
    const { rows: [current] } = await client.query('SELECT revision FROM scada_cameras WHERE id = $1', [camera]);
    await status(204, await send('DELETE', `/api/cameras/${camera}?revision=${current.revision}`));
    const without = await ok(await importFile(file, { withoutPasswords: 'true' }), 201);
    await restore(without.id);
    const { rows: [blank] } = await client.query('SELECT name, protected_password FROM scada_cameras WHERE id = $1', [camera]);
    assert.deepEqual(blank, { name: '大廳', protected_password: null });
    // 在同一台主機退回較早的版本，重新建立的攝影機也保有密碼
    await client.query('DELETE FROM scada_cameras WHERE id = $1', [camera]);
    await restore(saved.id);
    assert.ok((await client.query('SELECT protected_password FROM scada_cameras WHERE id = $1', [camera])).rows[0].protected_password);
    const { rows: [log] } = await client.query(`SELECT count(*)::int AS total FROM scada_audit_events AS event
      WHERE event::text LIKE '%案場-2026-pass%' OR event::text LIKE '%secret-%'`);
    assert.equal(log.total, 0, '作業紀錄不可有密碼');
    // 較早儲存、沒有保存攝影機密碼的版本要說明原因
    await client.query('UPDATE scada_config_versions SET camera_passwords = NULL WHERE id = $1', [saved.id]);
    assert.ok((await ok(await exportFile(saved.id, password), 400)).errors.password);
    console.log('PASS: config-versions / 忘記專案檔密碼仍可匯入其他設定，退回時保有本機攝影機密碼');
  } finally {
    await client.query('DELETE FROM scada_cameras WHERE id = $1', [camera]);
    await send('DELETE', `/api/equipment/${lift}`);
    await cleanup();
    await client.query('DELETE FROM scada_site_subsystem_pages WHERE page_id = $1', [page]);
    await client.query('DELETE FROM scada_site_pages WHERE id = $1', [page]);
    await client.query('DELETE FROM scada_config_versions WHERE NOT id = ANY($1::uuid[])', [earlier.map(item => item.id)]);
  }
}

export const scenario = {
  name: 'project-file-passwords',
  order: 491,
  run: ({ client, url, administrator }) => verifyProjectFilePasswords(client, url, administrator),
};
