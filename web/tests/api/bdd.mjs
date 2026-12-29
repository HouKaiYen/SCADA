// BDD 情境測試入口：啟動伺服器、建立管理員登入，再自動載入並依序執行 web/tests/api/*.mjs 內的情境。
//
// 情境描述契約（新增情境只需新增檔案，不必修改本檔）：
//   某個 *.mjs 檔案以 `export const scenario` 匯出（單一物件；同檔有多個情境時為陣列），即會被自動載入。
//   沒有這行匯出的檔案視為輔助／測試資料或獨立腳本（modbus-slave.mjs、camera-stream.mjs、camera-mediamtx.mjs 等），不會被載入。
//
//   export const scenario = {
//     name: 'site-pages',           // 必填：唯一名稱，失敗時用來辨識情境
//     order: 40,                    // 必填：整數，同一階段內由小到大執行；現有值以 10 為間隔，方便插入
//     phase: 'main',                // 選填：'main'（預設，管理員登入並重啟後）或 'afterRestart'（main 全部跑完後再重啟一次）
//     settings: { Key__Name: 'v' }, // 選填：伺服器環境變數，物件或 (ctx) => 物件（可為 async，於重啟前呼叫）
//     whileStopped: async (ctx) => { ... }, // 選填：'afterRestart' 情境在伺服器停止後、重新啟動前執行
//     needs: ['site-pages'],        // 選填：須在同一組先跑過的情境（分組平行執行時不會被拆開）
//     seconds: 60,                  // 選填：估計秒數，分組時用來平均分配；預設 10
//     run: async (ctx) => { ... },  // 必填：驗收內容；失敗請 throw（assert），成功請 console.log('PASS: ...')
//   };
//
//   ctx：{ url, client, administrator, camera, shared }
//     url            伺服器網址
//     client         已連線的 pg.Client（測試資料庫）
//     administrator  管理員登入 Cookie
//     camera         假攝影機串流（camera-stream.mjs），含 verify、takeOffline
//     shared         情境之間傳遞結果的物件，例如 camera-viewer 寫入 shared.cameraViewer 供後續情境使用
//
//   settings 的套用方式：'main' 階段情境的 settings（須為物件）合併後套用在每一次伺服器啟動（含登入前）；
//   'afterRestart' 與 'shortSessions' 情境的 settings 只套用在各自階段的那次重啟（後者在前者之後）；'trial' 最後執行，方式相同。
//   SCADA_BDD_SHARD=2/4 只跑第 2 組（共 4 組）；平行執行全部見 bdd-parallel.mjs。
//   同一階段內 order 不可重複。建立管理員與重啟前後的登入驗證（accounts.mjs）是前置步驟，由本檔直接呼叫。
import { spawn, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import pg from 'pg';
import { parseShard, selectShard } from './bdd-shards.mjs';
import { startCameraFixture } from './camera-stream.mjs';
import { verifyAccounts } from './accounts.mjs';
import { licenseDrives, licensePublicKey } from './licensing.mjs';

const project = fileURLToPath(new URL('../../../src/Scada.Server/', import.meta.url));
const fixtures = new URL('../../../tests/', import.meta.url);
const port = process.env.SCADA_BDD_PORT ?? '5080';
const url = 'http://127.0.0.1:' + port;

if (!process.env.ConnectionStrings__Scada || !process.env.PGDATABASE) {
  throw new Error('Configure ConnectionStrings__Scada and PGDATABASE for a dedicated test database.');
}

// 自動載入：匯出 scenario 的檔案即為情境，依階段與 order 排序。
async function discoverScenarios() {
  const here = new URL('.', import.meta.url);
  const files = (await readdir(here)).filter((file) => file.endsWith('.mjs') && file !== 'bdd.mjs').sort();
  const scenarios = [];
  for (const file of files) {
    // 先看原始碼再載入：獨立執行的腳本（如 camera-mediamtx.mjs）載入時就會執行，不能盲目 import。
    if (!/^export const scenario\b/m.test(await readFile(new URL(file, here), 'utf8'))) continue;
    const exported = (await import(new URL(file, here))).scenario;
    for (const item of [exported].flat()) {
      const phase = item.phase ?? 'main';
      assert.ok(item.name && Number.isInteger(item.order) && typeof item.run === 'function', `${file}: 情境缺少 name、order 或 run`);
      assert.ok(['main', 'afterRestart', 'shortSessions', 'trial'].includes(phase), `${file}: 未知的階段 ${phase}`);
      scenarios.push({ ...item, phase, file });
    }
  }
  scenarios.sort((a, b) => a.order - b.order);
  const seen = new Set();
  for (const item of scenarios) {
    const key = `${item.phase}:${item.order}`;
    assert.ok(!seen.has(key), `${item.file}: ${item.phase} 階段的 order ${item.order} 重複`);
    seen.add(key);
  }
  return scenarios;
}

const scenarios = selectShard(await discoverScenarios(), parseShard(process.env.SCADA_BDD_SHARD));
const mainScenarios = scenarios.filter((item) => item.phase === 'main');
const restartScenarios = scenarios.filter((item) => item.phase === 'afterRestart');
// 登入期限縮短會影響所有情境，因此另外重啟一次單獨執行。
const shortSessionScenarios = scenarios.filter((item) => item.phase === 'shortSessions');
// 試用時間用完會停止採集與控制，因此最後另外重啟一次單獨執行。
const trialScenarios = scenarios.filter((item) => item.phase === 'trial');
const baseSettings = Object.assign({}, ...mainScenarios.map((item) => item.settings));

const camera = await startCameraFixture();

function startServer(extraSettings = {}) {
  const published = process.env.SCADA_BDD_SERVER_EXE;
  const executable = published ? resolve(published) : 'dotnet';
  const args = published ? [] : ['bin/Debug/net10.0/Scada.Server.dll'];
  const child = spawn(executable, [...args, '--urls', url], {
    cwd: published ? dirname(executable) : project,
    env: {
      ...process.env,
      ...baseSettings,
      ...extraSettings,
      Licensing__PublicKey: licensePublicKey,
      Licensing__TestDrives: licenseDrives,
      CameraVideo__LocalHlsPort: String(camera.port),
      CameraVideo__RelayPassword: camera.relayPassword,
      CameraVideo__Streams__demo: 'fixture',
    },
    stdio: 'inherit',
    windowsHide: true,
  });
  return { process: child, exited: once(child, 'close') };
}

// 強制結束，才會留下異常結束的紀錄；Linux 預設的結束訊號是正常關閉，與 Windows 不同
async function stopServer({ process, exited }) {
  if (process.exitCode === null && process.signalCode === null) process.kill('SIGKILL');
  await exited;
}

async function ready({ process }) {
  // 首次啟動要建立整個資料庫，電腦忙碌時會超過 30 秒；伺服器結束時會立即失敗
  for (let attempt = 0; attempt < 90; attempt++) {
    if (process.exitCode !== null) throw new Error('SCADA exited before becoming ready.');
    const response = await fetch(url + '/api/health', {
      signal: AbortSignal.timeout(1000),
    }).catch(() => null);
    if (response?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('SCADA did not become ready.');
}

async function runScenarios(list, ctx) {
  for (const item of list) {
    const started = Date.now();
    try {
      await item.run(ctx);
      console.log(`TIME: ${item.name} ${Math.round((Date.now() - started) / 1000)}`);
    } catch (error) {
      console.error(`FAIL: scenario ${item.name} (${item.file})`);
      throw error;
    }
  }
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

  const client = new pg.Client({ connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    const ctx = { url, client, administrator, signInAdministrator: verifyAfterRestart, camera, shared: {} };
    await runScenarios(mainScenarios, ctx);
    for (const phase of [restartScenarios, shortSessionScenarios, trialScenarios].filter((list) => list.length > 0)) {
      const settings = Object.assign({}, ...await Promise.all(
        phase.map(async (item) => (typeof item.settings === 'function' ? item.settings(ctx) : item.settings))));
      await stopServer(server);
      for (const item of phase) await item.whileStopped?.(ctx);
      server = startServer(settings);
      await ready(server);
      await runScenarios(phase, ctx);
    }
  } finally {
    await client.end();
  }
} finally {
  await stopServer(server);
  await camera.close();
}
