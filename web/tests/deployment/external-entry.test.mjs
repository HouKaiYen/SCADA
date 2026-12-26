import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = path => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8');

// 規格 windows-deployment「外部入口提供的路徑」：Caddy 的允許清單要與伺服器現有的頁面與 API 一致。
const allowed = [...read('tools/deployment/Caddyfile.scada').matchAll(/^\s*path (.+)$/gm)]
  .flatMap(match => match[1].trim().split(/\s+/));
const covers = (pattern, path) => pattern.endsWith('*') ? path.startsWith(pattern.slice(0, -1)) : pattern === path;
const isAllowed = path => allowed.some(pattern => covers(pattern, path));

const sample = path => path.replace(/\{[^}]+\}/g, 'x');
const apis = Object.keys(JSON.parse(read('web/openapi/scada.json')).paths).map(sample);
/** 只在 SCADA 主機本機使用。 */
const localOnly = path => /^\/api\/(simulator|health)(\/|$)/.test(path);

it('畫面使用的 API 都可由外部入口使用', () => {
  expect(apis.length).toBeGreaterThan(100);
  expect(apis.filter(path => !localOnly(path) && !isAllowed(path))).toEqual([]);
});

it('模擬來源、服務狀態檢查與 API 文件只限本機', () => {
  expect(['/api/simulator/x', '/api/health', '/openapi/v1.json', '/api/unknown', '/api/pointsx'].filter(isAllowed)).toEqual([]);
});

it('允許清單沒有已移除的 API，也不整段開放', () => {
  const patterns = allowed.filter(pattern => pattern.startsWith('/api'));
  expect(patterns.filter(pattern => /^\/(api\/?)?\*?$/.test(pattern))).toEqual([]);
  expect(patterns.filter(pattern => !apis.some(path => covers(pattern, path)))).toEqual([]);
});

it('畫面網址、靜態檔與即時連線都可由外部入口開啟', () => {
  const list = read('src/Scada.Server/Program.cs').match(/string\[\] clientPages =\s*\[([\s\S]*?)\];/)[1];
  const pages = [...list.matchAll(/"([^"]+)"/g)].flatMap(([, page]) => {
    const [base] = page.split('/{');
    return page === base ? [base] : page.includes('{id:') ? [base + '/x'] : [base, base + '/x/y'];
  });
  expect(pages.length).toBeGreaterThan(8);
  const others = ['/', '/index.html', '/assets/index.js', '/hubs/realtime', '/hubs/realtime/negotiate'];
  expect([...pages, ...others].filter(path => !isAllowed(path))).toEqual([]);
});
