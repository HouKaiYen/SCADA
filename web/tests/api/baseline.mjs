import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const fixtures = new URL('../../../tests/', import.meta.url);

// 基準遷移與初始類別在重啟後仍在；再執行 point-identity.sql（點位穩定識別）。
export async function verifyBaseline(client) {
  const history = await client.query('SELECT "MigrationId" FROM "__EFMigrationsHistory" WHERE "MigrationId" = $1',
    ['20261201112430_Baseline']);
  assert.deepEqual(history.rows, [{ MigrationId: '20261201112430_Baseline' }]);
  const categories = await client.query('SELECT count(*)::integer AS count FROM scada_device_categories');
  assert.equal(categories.rows[0].count, 13);
  console.log('PASS: adopt-ef-core / baseline and initial categories persist across restart');

  const sql = await readFile(new URL('point-identity.sql', fixtures), 'utf8');
  await client.query(sql);
  console.log('PASS: point-management / 點位編輯與匯入驗收 (stable identity)');
}

export const scenario = {
  name: 'baseline',
  order: 60,
  run: ({ client }) => verifyBaseline(client),
};
