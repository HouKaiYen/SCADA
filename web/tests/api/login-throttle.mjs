import assert from 'node:assert/strict';
import { verifyThrottledLoginAudit } from './audit.mjs';

// 登入連續失敗受限（429），且已登入的監控不受影響。
export async function verifyLoginThrottle(client, url, administrator) {
  const throttledUser = 'throttled-bdd-user';
  const throttledSecret = 'Throttled-Secret-Value-7';
  let throttled = false;
  // 限制為每分鐘 20 次的固定時段；嘗試途中可能跨過一次時段重置，至少 41 次才保證有一個時段超過 20 次
  for (let attempt = 0; attempt < 41; attempt++) {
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
}

export const scenario = {
  name: 'login-throttle',
  order: 9900, // 主階段最後一個：會用完每分鐘的登入次數，之後伺服器重啟才歸零
  run: ({ client, url, administrator }) => verifyLoginThrottle(client, url, administrator),
};
