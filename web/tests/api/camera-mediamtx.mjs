import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { verifyAccounts } from './accounts.mjs';

const { SCADA_BDD_SERVER_EXE, SCADA_MEDIAMTX_EXE, SCADA_FFMPEG_EXE, ConnectionStrings__Scada } = process.env;
assert.ok(SCADA_BDD_SERVER_EXE && SCADA_MEDIAMTX_EXE && SCADA_FFMPEG_EXE && ConnectionStrings__Scada,
  'Set the three executable paths and ConnectionStrings__Scada for a fresh, dedicated test database.');

async function temporaryPort() {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((finish) => listener.close(finish));
  return port;
}

const scratch = await mkdtemp(join(tmpdir(), 'scada-camera-'));
const children = [];
function launch(executable, args, env = {}, cwd = scratch) {
  const child = spawn(resolve(executable), args, { env: { ...process.env, ...env }, cwd, windowsHide: true });
  let output = '';
  for (const pipe of [child.stdout, child.stderr]) {
    pipe.on('data', (chunk) => { output = (output + chunk).slice(-12000); });
  }
  const exited = new Promise((finish) => {
    child.once('close', finish);
    child.once('error', (error) => { output += error.message; finish(); });
  });
  const managed = { output: () => output, stop: async () => { child.kill(); await exited; } };
  children.push(managed);
  return managed;
}

async function until(check, description, timeout = 30000) {
  const started = Date.now();
  do {
    const result = await check();
    if (result) return result;
    await delay(250);
  } while (Date.now() - started < timeout);
  throw new Error(description);
}

function read(url, headers) {
  return fetch(url, { headers, signal: AbortSignal.timeout(3500) }).catch(() => null);
}

function listening(port) {
  return new Promise((finish) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    socket.setTimeout(1000);
    function complete(result) {
      socket.destroy();
      finish(result);
    }
    socket.once('connect', () => complete(true));
    socket.once('error', () => complete(false));
    socket.once('timeout', () => complete(false));
  });
}

/** 攝影機設定儲存後由 SCADA 同步到 MediaMTX；預覽在儲存前就能看。 */
async function verifySavedCameras({ scada, headers, source, secondSource, restartRelay }) {
  const send = (method, path, body, cookie = headers) => fetch(scada + path, {
    method, headers: { ...cookie, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
  });
  const expect = async (status, response) => {
    const text = await response.text();
    assert.equal(response.status, status, text);
    return text && JSON.parse(text);
  };
  /** 影像的解析度寫在主播放清單，用來分辨目前播放哪一個來源。 */
  const playing = (path, resolution) => until(async () => {
    const response = await read(scada + path, headers);
    return response?.ok && (await response.text()).includes('RESOLUTION=' + resolution);
  }, `${path} 沒有播放 ${resolution}`, 45000);
  const configuration = await expect(200, await send('GET', '/api/site/configuration'));
  const page = crypto.randomUUID();
  await expect(200, await send('PUT', '/api/site/configuration', { revision: configuration.revision,
    pages: [...configuration.pages, { id: page, name: '影像測試' }],
    subsystems: configuration.subsystems.map((item) => item.id === 'surveillance'
      ? { ...item, enabled: true, pageIds: [...item.pageIds, page] } : item) }));
  const id = crypto.randomUUID();
  const camera = (revision, url) => ({ revision, pageId: page, name: '測試', x: 1, y: 1, bearing: 0, fieldOfView: 70,
    source: { url, username: null, password: null } });
  const playlist = `/api/cameras/${id}/index.m3u8`;

  const preview = await expect(200, await send('POST', '/api/camera-previews', { source: camera(0, secondSource).source }));
  await playing(preview.playlistPath, '320x240');
  assert.equal((await read(scada + playlist, headers))?.status, 404);
  await expect(204, await send('DELETE', '/api/camera-previews/' + preview.id));
  assert.equal((await read(scada + preview.playlistPath, headers))?.status, 404);
  console.log('PASS: surveillance-graphics / 儲存前預覽影像，關閉後不能再播放');

  await expect(200, await send('PUT', '/api/cameras/' + id, camera(0, source)));
  await playing(playlist, '160x120');
  await expect(200, await send('PUT', '/api/cameras/' + id, camera(1, secondSource)));
  await playing(playlist, '320x240');
  assert.equal((await read(scada + playlist))?.status, 401);
  const unreachable = crypto.randomUUID();
  await expect(200, await send('PUT', '/api/cameras/' + unreachable, camera(0, 'rtsp://127.0.0.1:1/none')));
  await until(async () => {
    const list = await expect(200, await send('GET', '/api/cameras?pageId=' + page));
    return list.find((item) => item.id === id).online === true
      && list.find((item) => item.id === unreachable).online === false;
  }, '沒有回報攝影機連線狀態', 45000);
  console.log('PASS: surveillance-graphics / 儲存後可播放，更改來源後播放新來源');

  await restartRelay();
  await playing(playlist, '320x240');
  console.log('PASS: surveillance-graphics / 轉發程式重新啟動後自動恢復播放');

  await expect(204, await send('DELETE', `/api/cameras/${id}?revision=2`));
  assert.equal((await read(scada + playlist, headers))?.status, 404);
  console.log('PASS: surveillance-graphics / 刪除攝影機後不能播放');
}

try {
  const rtsp = await temporaryPort();
  const hls = await temporaryPort();
  const http = await temporaryPort();
  const control = await temporaryPort();
  const relayPassword = crypto.randomUUID();
  const source = `rtsp://127.0.0.1:${rtsp}/fixture`;
  const originConfig = join(scratch, 'origin.yml');
  await writeFile(originConfig, `rtspAddress: 127.0.0.1:${rtsp}
rtspTransports: [tcp]
hls: false
rtmp: false
srt: false
webrtc: false
moq: false
paths:
  fixture:
    source: publisher
  second:
    source: publisher
`);

  const origin = launch(SCADA_MEDIAMTX_EXE, [originConfig]);
  await until(() => listening(rtsp), 'RTSP fixture did not start');
  const publish = (target, size) => launch(SCADA_FFMPEG_EXE, [
    '-nostdin', '-hide_banner', '-loglevel', 'warning', '-re', '-f', 'lavfi', '-i',
    `testsrc2=size=${size}:rate=15`, '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency',
    '-pix_fmt', 'yuv420p', '-g', '15', '-f', 'rtsp', '-rtsp_transport', 'tcp', target,
  ]);
  const publisher = publish(source, '160x120');
  const secondSource = `rtsp://127.0.0.1:${rtsp}/second`;
  const secondPublisher = publish(secondSource, '320x240');
  await until(() => origin.output().split('is publishing').length > 2, 'FFmpeg did not publish the RTSP fixture');

  const template = fileURLToPath(new URL('../../../tools/deployment/mediamtx.template.yml', import.meta.url));
  const startRelay = () => launch(SCADA_MEDIAMTX_EXE, [template], {
    MTX_HLSADDRESS: `127.0.0.1:${hls}`,
    MTX_AUTHINTERNALUSERS_0_PASS: relayPassword,
    MTX_APIADDRESS: `127.0.0.1:${control}`,
    MTX_PATHS_FIXTURE_SOURCE: source,
    MTX_READTIMEOUT: '5s',
  });
  let relay = startRelay();
  const standardRelay = `http://127.0.0.1:${hls}/fixture/index.m3u8`;
  await until(() => listening(hls), 'MediaMTX relay did not start');

  const scada = `http://127.0.0.1:${http}`;
  launch(SCADA_BDD_SERVER_EXE, ['--urls', scada], {
    CameraVideo__LocalHlsPort: String(hls),
    CameraVideo__LocalApiPort: String(control),
    CameraVideo__AllowLocalSources: 'true',
    CameraVideo__RelayPassword: relayPassword,
    CameraVideo__Streams__demo: 'fixture',
  }, dirname(resolve(SCADA_BDD_SERVER_EXE)));
  await until(async () => (await read(scada + '/api/health'))?.ok, 'SCADA did not start');
  const login = await verifyAccounts(scada);
  const headers = { Cookie: await login() };
  const endpoint = scada + '/api/cameras/demo/index.m3u8';

  assert.equal((await read(endpoint))?.status, 401);
  const anonymousRelay = await read(standardRelay);
  assert.ok(anonymousRelay?.status === 401 || anonymousRelay?.status === 403);
  const manifest = await until(async () => {
    const response = await read(endpoint, headers);
    return response?.ok ? response.text() : null;
  }, 'SCADA did not relay a MediaMTX HLS manifest');
  const subPlaylist = manifest.split(/\r?\n/).find((line) => /^[\w-]+\.m3u8(?:\?session=[\w-]+)?$/.test(line));
  assert.ok(subPlaylist);
  const mediaResponse = await read(new URL(subPlaylist, endpoint), headers);
  assert.equal(mediaResponse?.status, 200);
  const mediaPlaylist = await mediaResponse.text();
  const segment = mediaPlaylist.split(/\r?\n/).find((line) => /^[\w-]+\.mp4(?:\?session=[\w-]+)?$/.test(line));
  assert.ok(segment);
  const segmentResponse = await read(new URL(segment, endpoint), headers);
  assert.equal(segmentResponse?.status, 200);
  const bytes = Buffer.from(await segmentResponse.arrayBuffer());
  assert.ok(bytes.includes('moof') && bytes.includes('mdat'), 'Expected an fMP4 video segment');
  assert.equal((await read(new URL(segment, endpoint)))?.status, 401);
  console.log('PASS: RTSP → MediaMTX → SCADA HLS 清單與 fMP4 影像片段，匿名存取遭拒');

  await verifySavedCameras({ scada, headers, source, secondSource, restartRelay: async () => {
    await relay.stop();
    relay = startRelay();
    await until(() => listening(hls), 'MediaMTX relay did not restart');
  } });

  await publisher.stop();
  await secondPublisher.stop();
  await origin.stop();
  await until(async () => (await read(endpoint, headers))?.status === 503,
    'SCADA did not report camera source outage');
  assert.equal((await read(scada + '/api/health'))?.status, 200);
  console.log('PASS: RTSP 來源斷線回傳 503，SCADA 仍可用');
} catch (error) {
  for (const child of children) console.error(child.output());
  throw error;
} finally {
  await Promise.all(children.map((child) => child.stop()));
  const verifiedScratch = await realpath(scratch);
  const verifiedTemp = await realpath(tmpdir());
  if (dirname(verifiedScratch) !== verifiedTemp || !basename(verifiedScratch).startsWith('scada-camera-')) {
    throw new Error('Unexpected temporary camera directory.');
  }
  await rm(verifiedScratch, { recursive: true, force: true });
}
