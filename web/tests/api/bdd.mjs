import { spawn, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import pg from 'pg';
import { verifyAcquisition } from './acquisition.mjs';
import { verifyAlarms } from './alarms.mjs';
import { verifyBacnetIp } from './bacnet-ip.mjs';
import { startCameraFixture } from './camera-stream.mjs';
import { verifyGraphics } from './graphics.mjs';
import { verifyGraphicBackup } from './graphic-backup.mjs';
import { verifyAccounts } from './accounts.mjs';
import { verifyAudit, verifyThrottledLoginAudit } from './audit.mjs';
import { verifyEnergyUsage } from './energy-usage.mjs';
import { verifyDemandConfiguration } from './demand-configuration.mjs';
import { verifyPointBinding } from './point-binding.mjs';
import { verifyPointBindingImport } from './point-binding-import.mjs';
import { verifyPointDecoding } from './point-decoding.mjs';
import { verifyPointReferences } from './point-references.mjs';
import { verifyRealtimeNotification } from './realtime.mjs';
import { verifyLightingFunctions } from './lighting-functions.mjs';
import { verifyPageSubscriptions } from './page-subscriptions.mjs';
import { verifyRealtimeScreens } from './realtime-screens.mjs';
import { verifyRoleAccess } from './role-access.mjs';
import { verifySubsystemGraphics } from './subsystem-graphics.mjs';
import { controlSettings, verifyEquipmentControl } from './equipment-control.mjs';
import { interlockSettings, verifyEquipmentInterlock } from './equipment-interlock.mjs';
import { prepareEquipmentSchedules, verifyEquipmentSchedules } from './equipment-schedule.mjs';
import { licensePublicKey, verifyLicensing } from './licensing.mjs';
import { verifyModbusConfiguration } from './modbus-configuration.mjs';
import { verifyModbusTcp } from './modbus-tcp.mjs';
import { verifyCommunicationStatus } from './communication-status.mjs';
import { verifyPointQuota } from './point-quota.mjs';
import { verifyReliability } from './reliability.mjs';
import { verifyAcquisitionConnections } from './acquisition-connections.mjs';
import { verifySiteConfiguration } from './site-configuration.mjs';
import { verifyEquipmentPointControl } from './equipment-control-points.mjs';
import { verifyEquipmentPoints } from './equipment-points.mjs';
import { verifyEquipmentLocks } from './equipment-locks.mjs';
import { verifyPointArming, verifyPointArmingAfterRestart } from './point-arming.mjs';

const project = fileURLToPath(new URL('../../../src/Scada.Server/', import.meta.url));
const fixtures = new URL('../../../tests/', import.meta.url);
const port = process.env.SCADA_BDD_PORT ?? '5080';
const url = 'http://127.0.0.1:' + port;

if (!process.env.ConnectionStrings__Scada || !process.env.PGDATABASE) {
  throw new Error('Configure ConnectionStrings__Scada and PGDATABASE for a dedicated test database.');
}

const camera = await startCameraFixture();

function startServer(scheduleSettings = {}) {
  const published = process.env.SCADA_BDD_SERVER_EXE;
  const executable = published ? resolve(published) : 'dotnet';
  const args = published ? [] : ['bin/Debug/net10.0/Scada.Server.dll'];
  const child = spawn(executable, [...args, '--urls', url], {
    cwd: published ? dirname(executable) : project,
    env: {
      ...process.env,
      ...controlSettings,
      ...interlockSettings,
      ...scheduleSettings,
      Licensing__PublicKey: licensePublicKey,
      CameraVideo__LocalHlsPort: String(camera.port),
      CameraVideo__RelayPassword: camera.relayPassword,
      CameraVideo__Streams__demo: 'fixture',
    },
    stdio: 'inherit',
    windowsHide: true,
  });
  return { process: child, exited: once(child, 'close') };
}

async function stopServer({ process, exited }) {
  if (process.exitCode === null && process.signalCode === null) process.kill();
  await exited;
}

async function ready({ process }) {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (process.exitCode !== null) throw new Error('SCADA exited before becoming ready.');
    const response = await fetch(url + '/api/health', {
      signal: AbortSignal.timeout(1000),
    }).catch(() => null);
    if (response?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('SCADA did not become ready.');
}

let server = startServer();
try {
  await ready(server);
  const bootstrap = spawnSync(
    'pwsh',
    ['-NoProfile', '-File', fileURLToPath(new URL('Test-Bootstrap.ps1', fixtures)), '-BaseUrl', url],
    { stdio: 'inherit', windowsHide: true },
  );
  if (bootstrap.error) throw bootstrap.error;
  if (bootstrap.status !== 0) throw new Error('Bootstrap scenario failed.');
  const spoofedRemote = await fetch(url + '/api/health', {
    headers: { 'X-Forwarded-For': '198.51.100.20', 'X-Forwarded-Proto': 'https' },
  });
  assert.equal(spoofedRemote.status, 403, '未核准的轉發標頭不得繞過本機入口限制');

  const verifyAfterRestart = await verifyAccounts(url);
  await stopServer(server);
  server = startServer();
  await ready(server);
  const administrator = await verifyAfterRestart();
  const headers = { Cookie: administrator };
  const unauthorized = await fetch(url + '/api/graphics/');
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.headers.get('location'), null);
  for (const path of [
    '/api/alarms?limit=invalid',
    '/api/alarms?limit=',
    '/api/alarms?limit=1&limit=2',
    '/api/reliability/devices/00000000-0000-0000-0000-000000000000/report',
  ]) {
    const invalid = await fetch(url + path, { headers });
    assert.equal(invalid.status, 400);
    assert.equal(await invalid.text(), '');
  }
  const malformed = await fetch(url + '/api/points', {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: '{',
  });
  assert.equal(malformed.status, 400);
  assert.equal(await malformed.text(), '');
  const unsupported = await fetch(url + '/api/points', {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'text/plain' },
    body: '{}',
  });
  assert.equal(unsupported.status, 415);
  assert.equal(await unsupported.text(), '');
  assert.equal((await fetch(url + '/openapi/v1.json', { headers })).status, 404, '正式環境不公開 OpenAPI 文件');
  console.log('PASS: api-architecture / request binding, authorization and error contract');
  const cameraViewer = await camera.verify(url, administrator);
  await verifyLicensing(url, administrator);
  await verifyPointQuota(url, administrator);

  // OpenSpec point-management / 點位編輯與匯入驗收 (stable identity portion).
  const client = new pg.Client({ connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    await verifyDemandConfiguration(client, url, administrator, cameraViewer);
    const history = await client.query('SELECT "MigrationId" FROM "__EFMigrationsHistory" WHERE "MigrationId" = $1',
      ['20261201112430_Baseline']);
    assert.deepEqual(history.rows, [{ MigrationId: '20261201112430_Baseline' }]);
    const categories = await client.query('SELECT count(*)::integer AS count FROM scada_device_categories');
    assert.equal(categories.rows[0].count, 13);
    console.log('PASS: adopt-ef-core / baseline and initial categories persist across restart');

    const scenario = await readFile(new URL('point-identity.sql', fixtures), 'utf8');
    await client.query(scenario);
    console.log('PASS: point-management / 點位編輯與匯入驗收 (stable identity)');
    await verifyRealtimeNotification(url, administrator, 'PointSamplesChanged',
      () => verifyAcquisition(client, url, administrator));
    await verifyEquipmentControl(client, url, administrator);
    await verifyEquipmentInterlock(client, url, administrator);
    await verifyGraphics(client, url, administrator);
    await verifyGraphicBackup(url, administrator, cameraViewer);
    await verifyPointBinding(url, administrator);
    await verifyPointReferences(client, url, administrator);
    // 稽核查詢只回傳最近 200 筆：放在產生大量稽核事件的授權與設備情境之前
    await verifyAudit(url, administrator, client);
    await verifyPointBindingImport(url, administrator);
    await verifyPointDecoding(client, url, administrator);
    await verifyEnergyUsage(client, url, administrator);
    await verifyRoleAccess(url, administrator, client);
    await verifySubsystemGraphics(url, administrator, client);
    await verifySiteConfiguration(url, administrator, client);
    await verifyEquipmentPoints(client, url, administrator);
    await verifyLightingFunctions(client, url, administrator);
    await verifyEquipmentLocks(url, administrator);
    await verifyEquipmentPointControl(client, url, administrator);
    // 登入每分鐘有次數限制；本情境需要登入新帳號，與登入速率限制情境相隔夠遠
    const pointArming = await verifyPointArming(client, url, administrator);
    // 通訊測試產生大量稽核事件，放在稽核驗收之後。
    await verifyAcquisitionConnections(client, url, administrator);
    await verifyModbusConfiguration(client);
    await verifyModbusTcp(client, url, administrator);
    await verifyCommunicationStatus(client, url, administrator);
    await verifyRealtimeNotification(url, administrator, 'AlarmsChanged',
      () => verifyAlarms(client, url, administrator, cameraViewer, camera.takeOffline));
    const demoPoint = await verifyPageSubscriptions(client, url, administrator);
    await verifyRealtimeScreens(client, url, administrator, demoPoint);
    await verifyBacnetIp(client, url, administrator);
    const throttledUser = 'throttled-bdd-user';
    const throttledSecret = 'Throttled-Secret-Value-7';
    let throttled = false;
    for (let attempt = 0; attempt < 25; attempt++) {
      const response = await fetch(url + '/api/sessions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: throttledUser, password: throttledSecret }),
      });
      if (response.status === 429) {
        assert.ok(Number(response.headers.get('retry-after')) > 0);
        throttled = true;
        break;
      }
      assert.equal(response.status, 401);
    }
    assert.equal(throttled, true, '連續登入失敗應受到限制');
    await verifyThrottledLoginAudit(client, throttledUser, throttledSecret);
    assert.equal((await fetch(url + '/api/alarms?state=active', { headers: { Cookie: administrator } })).status, 200);
    console.log('PASS: access-and-licensing / login throttling preserves authenticated monitoring');
    await verifyReliability(client, url, administrator);
    await stopServer(server);
    server = startServer(await prepareEquipmentSchedules());
    await ready(server);
    await verifyEquipmentSchedules(client);
    await verifyPointArmingAfterRestart(client, pointArming);
  } finally {
    await client.end();
  }
} finally {
  await stopServer(server);
  await camera.close();
}
