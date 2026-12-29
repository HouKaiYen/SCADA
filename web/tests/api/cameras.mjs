import assert from 'node:assert/strict';
import { energyContext } from './energy-context.mjs';

// 規格 surveillance-graphics、elevator-graphics：攝影機與車廂監視器的設定、來源檢查與憑證保護。
async function verifyCameras(client, url, administrator) {
  const { send, status, ok, read, addEquipment, createUser, enableSubsystem, cleanup } =
    await energyContext(client, url, administrator);
  const page = crypto.randomUUID();
  const list = `/api/cameras?pageId=${page}`;
  const camera = crypto.randomUUID();
  const body = (changes = {}) => ({ revision: 0, pageId: page, name: '大廳', x: 50, y: 40, bearing: 90, fieldOfView: 70,
    source: { url: null, username: null, password: null }, ...changes });
  const source = (text, more = {}) => ({ url: text, username: null, password: null, ...more });
  const put = (id, changes, cookie) => send('PUT', `/api/cameras/${id}`, body(changes), cookie);
  const secrets = async table => (await client.query(`SELECT protected_password FROM ${table}`)).rows.map(row => row.protected_password);
  try {
    await enableSubsystem('surveillance');
    await enableSubsystem('elevator');
    await client.query(`INSERT INTO scada_site_pages (id, name, sort_order) VALUES ($1, 'CAM 5F', 900)`, [page]);
    await client.query(`INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ('surveillance', $1), ('elevator', $1)`, [page]);

    // 編號由伺服器依頁面取下一個可用的號碼
    const created = await ok(await put(camera));
    assert.deepEqual([created.number, created.revision, created.configured, created.source],
      [1, 1, false, { url: null, username: null, hasPassword: false }]);
    const second = crypto.randomUUID();
    assert.equal((await ok(await put(second, { name: '電梯廳' }))).number, 2);
    await status(204, await send('DELETE', `/api/cameras/${camera}?revision=1`));
    assert.equal((await ok(await put(camera))).number, 1);
    console.log('PASS: surveillance-graphics / 新增攝影機使用下一個可用編號');

    let revision = 1;
    for (const text of ['rtsp://192.168.1.10:554/stream1', 'rtsps://nvr.local:322/ch1', 'rtmp://192.168.1.10/live/a',
      'srt://192.168.1.10:8890?streamid=read:a', 'http://192.168.1.10/live/index.m3u8']) {
      const saved = await ok(await put(camera, { revision, source: source(text) }));
      assert.equal(saved.source.url, text);
      revision = saved.revision;
    }
    for (const text of ['ftp://192.168.1.10/a', 'rtsp://', 'rtsp://192.168.1.999/a', 'rtsp://192.168.1.10:70000/a',
      'http://192.168.1.10/', 'rtsp://127.0.0.1/a', 'rtsp://localhost/a', 'rtsp://169.254.1.1/a', 'rtsp://a b/c'])
      assert.ok((await ok(await put(camera, { revision, source: source(text) }), 400)).errors['source.url'], text);
    console.log('PASS: surveillance-graphics / 五種協定可儲存，錯誤的連結不儲存並指出原因');

    const split = await ok(await put(camera, { revision, source: source('rtsp://admin:p%40ss@192.168.1.10/stream1') }));
    assert.deepEqual(split.source, { url: 'rtsp://192.168.1.10/stream1', username: 'admin', hasPassword: true });
    const [stored] = (await secrets('scada_cameras')).filter(Boolean);
    assert.ok(stored && !stored.includes('p@ss') && !stored.includes('p%40ss'));
    // 沒有提供密碼時沿用，空白為清除
    const kept = await ok(await put(camera, { revision: split.revision, source: source('rtsp://192.168.1.10/s2', { username: 'admin' }) }));
    assert.equal(kept.source.hasPassword, true);
    assert.deepEqual((await secrets('scada_cameras')).filter(Boolean), [stored]);
    const cleared = await ok(await put(camera, { revision: kept.revision,
      source: source('rtsp://192.168.1.10/s2', { username: 'admin', password: '' }) }));
    assert.equal(cleared.source.hasPassword, false);
    const last = await ok(await put(camera, { revision: cleared.revision,
      source: source('rtsp://192.168.1.10/s2', { username: 'admin', password: 'secret-9' }) }));
    console.log('PASS: surveillance-graphics / 連結中的憑證拆開保存，密碼加密且不回傳');

    await status(409, await put(camera, { revision: 1 }));
    await status(404, await put(crypto.randomUUID(), { pageId: crypto.randomUUID() }));
    for (const wrong of [{ name: ' ' }, { x: 101 }, { bearing: 360 }, { fieldOfView: 10 }, { fieldOfView: 151 }])
      await status(400, await put(camera, { revision: last.revision, ...wrong }));

    const viewer = await createUser('cam-viewer', [{ id: 'surveillance', actions: ['view'] }]);
    const text = await (await status(200, await send('GET', list, undefined, viewer))).text();
    for (const hidden of ['192.168', 'admin', 'secret-9', 'rtsp']) assert.ok(!text.includes(hidden), hidden);
    assert.deepEqual(JSON.parse(text).map(item => [item.number, item.configured, item.source]),
      [[1, true, null], [2, false, null]]);
    await status(403, await put(camera, { revision: last.revision }, viewer));
    await status(403, await send('DELETE', `/api/cameras/${camera}?revision=${last.revision}`, undefined, viewer));
    const outsider = await createUser('cam-outsider', [{ id: 'elevator', actions: ['view'] }]);
    await status(403, await send('GET', list, undefined, outsider));
    await status(401, await send('GET', list, undefined, ''));
    console.log('PASS: surveillance-graphics / 監控使用者看不到來源與憑證，沒有權限不能讀取或修改');

    // 播放依所屬子系統授權；預覽只限工程人員，且不接受伺服器本機位址
    const play = cookie => send('GET', `/api/cameras/${camera}/index.m3u8`, undefined, cookie);
    await status(401, await play(''));
    await status(403, await play(outsider));
    await status(503, await play(viewer));
    await status(404, await send('GET', `/api/cameras/${second}/index.m3u8`, undefined, viewer));
    const preview = (text, cookie) => send('POST', '/api/camera-previews', { source: source(text) }, cookie);
    await status(403, await preview('rtsp://192.168.1.10/a', viewer));
    for (const local of ['rtsp://127.0.0.1/a', 'rtsp://[::1]/a', 'rtsp://169.254.1.1/a', ''])
      assert.ok((await ok(await preview(local), 400)).errors['source.url'], local);
    console.log('PASS: surveillance-graphics / 播放與預覽的權限，預覽拒絕伺服器本機位址');

    const lift = crypto.randomUUID();
    await status(201, await send('POST', '/api/equipment', { id: lift, name: 'CAM 客梯', subsystemId: 'elevator', pageId: page }));
    const other = await addEquipment('CAM 電表');
    const cabin = `/api/elevator-cameras/${lift}`;
    assert.deepEqual((await read('/api/elevator-cameras')).find(item => item.equipmentId === lift),
      { equipmentId: lift, revision: 0, configured: false, online: null, source: { url: null, username: null, hasPassword: false } });
    const saved = await ok(await send('PUT', cabin, { revision: 0, source: source('rtsp://user:pw@192.168.1.20/cabin') }));
    assert.deepEqual([saved.revision, saved.source], [1, { url: 'rtsp://192.168.1.20/cabin', username: 'user', hasPassword: true }]);
    await status(409, await send('PUT', cabin, { revision: 0, source: source(null) }));
    assert.ok((await ok(await send('PUT', cabin, { revision: 1, source: source('rtsp://') }), 400)).errors['source.url']);
    await status(404, await send('PUT', `/api/elevator-cameras/${other}`, { revision: 0, source: source(null) }));
    const seen = await (await status(200, await send('GET', '/api/elevator-cameras', undefined, outsider))).text();
    assert.ok(seen.includes(lift) && !seen.includes('192.168') && !seen.includes('user'));
    await status(403, await send('GET', '/api/elevator-cameras', undefined, viewer));
    // 規格 realtime-monitoring「直接開啟電梯頁」：不分頁面取得全部電梯，沒有查看權限者拒絕
    const lifts = '/api/screens/subsystem:elevator/snapshot';
    const screen = await (await status(200, await send('GET', lifts, undefined, outsider))).json();
    assert.ok(screen.equipment.some(item => item.id === lift));
    assert.ok(!screen.equipment.some(item => item.id === other));
    await status(403, await send('GET', lifts, undefined, viewer));
    console.log('PASS: realtime-monitoring / 直接開啟電梯頁取得全部電梯，沒有權限者拒絕');
    await status(204, await send('DELETE', `/api/equipment/${lift}`));
    assert.equal((await client.query('SELECT 1 FROM scada_elevator_cameras WHERE equipment_id = $1', [lift])).rowCount, 0);
    console.log('PASS: elevator-graphics / 車廂監視器來源依電梯保存，憑證規則與攝影機相同');

    // 刪除頁面會一併刪除攝影機，先提醒
    const configuration = await read('/api/site/configuration');
    const without = { revision: configuration.revision, pages: configuration.pages.filter(item => item.id !== page),
      subsystems: configuration.subsystems.map(item => {
        const pageIds = item.pageIds.filter(id => id !== page);
        return { ...item, pageIds, enabled: item.enabled && (pageIds.length > 0 || item.pageIds.length === 0) };
      }) };
    const problem = await ok(await send('PUT', '/api/site/configuration', without), 409);
    assert.deepEqual([problem.code, problem.layouts.map(item => item.pageId)], ['layoutsInUse', [page]]);
    await status(200, await send('PUT', '/api/site/configuration', { ...without, removeLayouts: true }));
    const { rows: [{ count }] } = await client.query('SELECT count(*)::int FROM scada_cameras WHERE page_id = $1', [page]);
    assert.equal(count, 0);
    console.log('PASS: surveillance-graphics / 刪除有攝影機的頁面前先提醒');
  } finally {
    await client.query('DELETE FROM scada_site_subsystem_pages WHERE page_id = $1', [page]);
    await client.query('DELETE FROM scada_site_pages WHERE id = $1', [page]);
    await cleanup();
  }
}

export const scenario = {
  name: 'cameras',
  order: 416,
  run: ({ url, administrator, client }) => verifyCameras(client, url, administrator),
};
