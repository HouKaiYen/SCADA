import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const fixtureDirectory = new URL('../../tests/legacy-database/', import.meta.url);
const tables = [
  'scada_schema_migrations', 'scada_device_categories', 'scada_devices',
  'scada_points', 'scada_point_bindings', 'scada_accounts', 'scada_offline_license',
];

async function snapshot(client) {
  const rows = {};
  for (const table of tables) {
    rows[table] = (await client.query(`SELECT * FROM ${table} ORDER BY 1`)).rows;
  }
  return rows;
}

async function usingLegacySchema(schema, run) {
  const client = new pg.Client({ connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    const { rows: [administrator] } = await client.query(
      "SELECT username, password_hash, role, password_change_required FROM scada_accounts WHERE username = 'admin'",
    );
    const { rows: [license] } = await client.query('SELECT payload, signature FROM scada_offline_license');
    await client.query(`CREATE SCHEMA ${schema}`);
    try {
      await client.query(`SET search_path TO ${schema}`);
      for (const file of (await readdir(fixtureDirectory)).sort()) {
        await client.query(await readFile(new URL(file, fixtureDirectory), 'utf8'));
      }
      await client.query(
        'INSERT INTO scada_accounts VALUES ($1, $2, $3, $4)',
        [administrator.username, administrator.password_hash, administrator.role, administrator.password_change_required],
      );
      await client.query('INSERT INTO scada_schema_migrations (version) VALUES (3)');
      await client.query(
        'INSERT INTO scada_offline_license (payload, signature) VALUES ($1, $2)',
        [license.payload, license.signature],
      );
      await client.query(`
        WITH device AS (
          INSERT INTO scada_devices (category_code, name) VALUES ('ventilation', 'Legacy device') RETURNING id
        ), point AS (
          INSERT INTO scada_points (device_id, name, enabled) SELECT id, 'Legacy point', true FROM device RETURNING id
        )
        INSERT INTO scada_point_bindings (point_id, address) SELECT id, 'Legacy address' FROM point
      `);
      await run(client, process.env.ConnectionStrings__Scada + ';Search Path=' + schema);
    } finally {
      await client.query(`DROP SCHEMA ${schema} CASCADE`);
    }
  } finally {
    await client.end();
  }
}

export async function verifyDatabaseMigration(startServer, stopServer, ready, verifyLogin) {
  await usingLegacySchema('bdd_legacy', async (client, connectionString) => {
    const before = await snapshot(client);
    for (let attempt = 0; attempt < 2; attempt++) {
      const server = startServer(connectionString);
      try {
        await ready(server);
        await verifyLogin();
        const { rows: [history] } = await client.query(
          'SELECT count(*)::integer AS count FROM "__EFMigrationsHistory"',
        );
        assert.equal(history.count, 1);
        assert.deepEqual(await snapshot(client), before);
      } finally {
        await stopServer(server);
      }
    }
    console.log('PASS: adopt-ef-core / legacy data and history survive takeover and restart');
  });

  await usingLegacySchema('bdd_schema_drift', async (client, connectionString) => {
    await client.query('ALTER TABLE scada_points DROP CONSTRAINT scada_points_name_check');
    const before = await snapshot(client);
    const server = startServer(connectionString, 'SCADA baseline: legacy table scada_points');
    try {
      await assert.rejects(ready(server), /exited before becoming ready/);
      const [exitCode] = await server.exited;
      assert.notEqual(exitCode, 0);
      assert.equal(server.expectedFailureObserved(), true);
      const { rows: [history] } = await client.query(
        "SELECT to_regclass('\"__EFMigrationsHistory\"') AS name",
      );
      if (history.name !== null) {
        const { rowCount } = await client.query('SELECT 1 FROM "__EFMigrationsHistory"');
        assert.equal(rowCount, 0);
      }
      assert.deepEqual(await snapshot(client), before);
    } finally {
      await stopServer(server);
    }
    console.log('PASS: adopt-ef-core / schema drift stops takeover before baseline registration');
  });
}
