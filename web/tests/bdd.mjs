import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const project = fileURLToPath(new URL('../../src/Scada.Server/', import.meta.url));
const fixtures = new URL('../../tests/', import.meta.url);
const port = process.env.SCADA_BDD_PORT ?? '5080';
const url = 'http://127.0.0.1:' + port;

if (!process.env.ConnectionStrings__Scada || !process.env.PGDATABASE) {
  throw new Error('Configure ConnectionStrings__Scada and PGDATABASE for a dedicated test database.');
}

const server = spawn('dotnet', ['bin/Debug/net10.0/Scada.Server.dll', '--urls', url], {
  cwd: project,
  stdio: 'inherit',
  windowsHide: true,
});
const exited = once(server, 'exit');

async function ready() {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (server.exitCode !== null) throw new Error('SCADA exited before becoming ready.');
    const response = await fetch(url + '/api/health', {
      signal: AbortSignal.timeout(1000),
    }).catch(() => null);
    if (response?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('SCADA did not become ready.');
}

try {
  await ready();
  const bootstrap = spawnSync(
    'pwsh',
    ['-NoProfile', '-File', fileURLToPath(new URL('Test-Bootstrap.ps1', fixtures)), '-BaseUrl', url],
    { stdio: 'inherit', windowsHide: true },
  );
  if (bootstrap.error) throw bootstrap.error;
  if (bootstrap.status !== 0) throw new Error('Bootstrap scenario failed.');

  // OpenSpec point-management / 點位編輯與匯入驗收 (stable identity portion).
  const client = new pg.Client({ connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    const scenario = await readFile(new URL('point-identity.sql', fixtures), 'utf8');
    await client.query(scenario);
    console.log('PASS: point-management / 點位編輯與匯入驗收 (stable identity)');
  } finally {
    await client.end();
  }
} finally {
  if (server.exitCode === null && server.signalCode === null) server.kill();
  await exited;
}
