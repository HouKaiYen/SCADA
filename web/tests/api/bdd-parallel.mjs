// 平行執行整套 BDD：分成數組，每組各用自己的資料庫與伺服器，互不干擾。
//   用法：npm run test:bdd:parallel -- [組數]（預設 4）
//   連線設定與 test:bdd 相同；各組資料庫為 `{PGDATABASE}_shard{編號}`，由本程式建立，全部通過後刪除。
//   各組完整輸出存在暫存資料夾，失敗時印出路徑並保留該組資料庫供追查。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const total = Number(process.argv[2] ?? 4);
assert.ok(Number.isInteger(total) && total >= 1 && total <= 8, '組數須為 1–8');
const base = process.env.PGDATABASE;
const connection = process.env.ConnectionStrings__Scada;
assert.ok(base && connection, 'Configure ConnectionStrings__Scada and PGDATABASE for a dedicated test database.');
assert.match(base, /^scada_(bdd|ci)[a-z0-9_]*$/, '只能使用專用測試資料庫（scada_bdd…、scada_ci…）');
const firstPort = Number(process.env.SCADA_BDD_PORT ?? 5080);
const logs = await mkdtemp(join(tmpdir(), 'scada-bdd-'));
const started = Date.now();
const elapsed = () => `${Math.round((Date.now() - started) / 1000)} 秒`;

async function admin(work) {
  const client = new pg.Client({ connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

async function runShard(index) {
  const database = `${base}_shard${index}`;
  await admin(async client => {
    await client.query(`DROP DATABASE IF EXISTS ${database}`);
    await client.query(`CREATE DATABASE ${database}`);
  });
  const log = join(logs, `shard${index}.log`);
  const output = createWriteStream(log);
  const child = spawn(process.execPath, [fileURLToPath(new URL('bdd.mjs', import.meta.url))], {
    env: {
      ...process.env,
      PGDATABASE: database,
      ConnectionStrings__Scada: connection.replace(/Database=[^;]*/i, `Database=${database}`),
      SCADA_BDD_PORT: String(firstPort + index - 1),
      SCADA_BDD_SHARD: `${index}/${total}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let passed = 0;
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on('line', line => {
      output.write(line + '\n');
      if (line.startsWith('PASS: ')) passed++;
      if (/^(PASS|FAIL|TIME): /.test(line)) console.log(line);
    });
  }
  const [code] = await once(child, 'close');
  output.end();
  console.log(`第 ${index} 組${code === 0 ? '通過' : '失敗'}：${passed} 項，${elapsed()}，記錄 ${log}`);
  if (code === 0) await admin(client => client.query(`DROP DATABASE IF EXISTS ${database}`));
  return { passed, ok: code === 0 };
}

const results = await Promise.all(Array.from({ length: total }, (_, index) => runShard(index + 1)));
console.log(`合計 ${results.reduce((sum, item) => sum + item.passed, 0)} 項通過，${results.filter(item => !item.ok).length} 組失敗，${elapsed()}`);
process.exitCode = results.every(item => item.ok) ? 0 : 1;
