import assert from 'node:assert/strict';

// 畫面網址直接開啟或重新整理時回傳首頁，由前端決定顯示內容；API 與檔案不受影響。
export async function verifyClientPages(url) {
  for (const path of [
    '/', '/login', '/change-password', '/icons',
    '/monitoring', '/monitoring/records', '/monitoring/subsystems/hvac?page=1f',
    '/engineering', '/engineering?step=points', '/engineering/graphics/reliability',
  ]) {
    const response = await fetch(url + path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type') ?? '', /text\/html/, path);
    // 更新版本後，已開過的瀏覽器要取得新的首頁
    assert.equal(response.headers.get('cache-control'), 'no-cache', path);
    assert.match(await response.text(), /id="root"/, path);
    // 只執行本站的程式檔，混進網頁的程式不執行；其他網站不能嵌入
    const policy = response.headers.get('content-security-policy') ?? '';
    assert.match(policy, /script-src 'self';/, path);
    assert.match(policy, /frame-ancestors 'none'/, path);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff', path);
  }
  // 正式打包的程式要含完整應用程式，不是只有外框
  const html = await (await fetch(url + '/login')).text();
  const script = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(script, '首頁載入打包後的程式');
  const bundle = await fetch(url + script);
  // 檔名含內容雜湊，內容不會變
  assert.equal(bundle.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.match(await bundle.text(), /監控總覽/);
  for (const path of ['/api/not-existing', '/hubs/not-existing', '/monitoring/missing.js', '/not-a-page'])
    assert.equal((await fetch(url + path)).status, 404, path);
  console.log('PASS: scada-workspaces / 直接開啟或重新整理任何畫面網址');
}

export const scenario = {
  name: 'client-pages',
  order: 5,
  run: ({ url }) => verifyClientPages(url),
};
