import assert from 'node:assert/strict';
import { demoPoint } from './role-fixtures.mjs';

// 規格 data-integrity「舊圖控路徑」：自帶背景圖的獨立圖控已移除；讀值照樣更新。
export async function verifyGraphics(client, url, administrator) {
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  for (const [method, path] of [
    ['GET', ''], ['GET', '/demo-fan'], ['PUT', '/demo-fan'], ['GET', '/demo-fan/background'],
    ['GET', '/demo-fan/samples'], ['GET', '/demo-fan/backup'], ['GET', '/backup/bundle'],
  ]) {
    const response = await fetch(url + '/api/graphics' + path, { method, headers });
    assert.equal(response.status, 404, `${method} /api/graphics${path}`);
  }
  const point = await demoPoint(client);
  assert.equal((await fetch(url + '/api/simulator/' + point.address, {
    method: 'PUT', headers, body: JSON.stringify({ value: 34 }),
  })).status, 204);
  let latest;
  for (let attempt = 0; attempt < 70 && latest?.value !== 34; attempt++) {
    latest = await (await fetch(url + `/api/points/${point.id}/latest`, { headers })).json();
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(latest.value, 34);
  assert.equal(latest.quality, 'good');
  console.log('PASS: data-integrity / legacy graphic paths are gone and the latest sample still updates');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'graphics',
  order: 100,
  run: async ({ url, administrator, client }) => {
    await verifyGraphics(client, url, administrator);
  },
};
