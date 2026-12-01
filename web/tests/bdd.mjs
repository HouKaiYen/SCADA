import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import pg from 'pg';
import { verifyAccounts } from './accounts.mjs';
import { verifyDatabaseMigration } from './database-migration.mjs';
import { licensePublicKey, verifyLicensing } from './licensing.mjs';
import { verifyPointQuota } from './point-quota.mjs';

const project = fileURLToPath(new URL('../../src/Scada.Server/', import.meta.url));
const fixtures = new URL('../../tests/', import.meta.url);
const port = process.env.SCADA_BDD_PORT ?? '5080';
const url = 'http://127.0.0.1:' + port;

if (!process.env.ConnectionStrings__Scada || !process.env.PGDATABASE) {
  throw new Error('Configure ConnectionStrings__Scada and PGDATABASE for a dedicated test database.');
}

function startServer(connectionString = process.env.ConnectionStrings__Scada, expectedFailure) {
  const published = process.env.SCADA_BDD_SERVER_EXE;
  const executable = published ? resolve(published) : 'dotnet';
  const args = published ? [] : ['bin/Debug/net10.0/Scada.Server.dll'];
  const child = spawn(executable, [...args, '--urls', url], {
    cwd: published ? dirname(executable) : project,
    env: { ...process.env, ConnectionStrings__Scada: connectionString, Licensing__PublicKey: licensePublicKey },
    stdio: expectedFailure ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    windowsHide: true,
  });
  let output = '';
  if (expectedFailure) {
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (chunk) => { output += chunk; });
    }
  }
  return {
    process: child,
    exited: once(child, 'close'),
    expectedFailureObserved: () => output.includes(expectedFailure),
  };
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

  const verifyAfterRestart = await verifyAccounts(url);
  await stopServer(server);
  server = startServer();
  await ready(server);
  const administrator = await verifyAfterRestart();
  await verifyLicensing(url, administrator);
  await verifyPointQuota(url, administrator);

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
  await stopServer(server);
  await verifyDatabaseMigration(startServer, stopServer, ready, verifyAfterRestart);
} finally {
  await stopServer(server);
}
