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

try {
  const rtsp = await temporaryPort();
  const hls = await temporaryPort();
  const http = await temporaryPort();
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
`);

  const origin = launch(SCADA_MEDIAMTX_EXE, [originConfig]);
  await until(() => listening(rtsp), 'RTSP fixture did not start');
  const publisher = launch(SCADA_FFMPEG_EXE, [
    '-nostdin', '-hide_banner', '-loglevel', 'warning', '-re', '-f', 'lavfi', '-i',
    'testsrc2=size=160x120:rate=15', '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency',
    '-pix_fmt', 'yuv420p', '-g', '15', '-f', 'rtsp', '-rtsp_transport', 'tcp', source,
  ]);
  await until(() => origin.output().includes('is publishing'), 'FFmpeg did not publish the RTSP fixture');

  const template = fileURLToPath(new URL('../../../tools/deployment/mediamtx.template.yml', import.meta.url));
  launch(SCADA_MEDIAMTX_EXE, [template], {
    MTX_HLSADDRESS: `127.0.0.1:${hls}`,
    MTX_AUTHINTERNALUSERS_0_PASS: relayPassword,
    MTX_AUTHINTERNALUSERS_0_PERMISSIONS_0_PATH: 'fixture',
    MTX_PATHS_FIXTURE_SOURCE: source,
    MTX_READTIMEOUT: '5s',
  });
  const standardRelay = `http://127.0.0.1:${hls}/fixture/index.m3u8`;
  await until(() => listening(hls), 'MediaMTX relay did not start');

  const scada = `http://127.0.0.1:${http}`;
  launch(SCADA_BDD_SERVER_EXE, ['--urls', scada], {
    CameraVideo__LocalHlsPort: String(hls),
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

  await publisher.stop();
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
