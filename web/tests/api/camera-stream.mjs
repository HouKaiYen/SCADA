import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';

export async function startCameraFixture() {
  const requests = [];
  const relayPassword = crypto.randomUUID();
  const relayAuthorization = 'Basic ' + Buffer.from('scada-relay:' + relayPassword).toString('base64');
  let online = true;
  const session = crypto.randomUUID();
  const upstream = createServer((req, res) => {
    if (req.headers.authorization !== relayAuthorization) {
      res.writeHead(401).end();
      return;
    }
    assert.equal(req.headers.cookie, undefined);
    requests.push(req.url);
    if (req.url === '/fixture/index.m3u8') {
      if (online) res.end('#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:1,\nsegment.mp4\n');
      else res.writeHead(404).end();
    } else if (req.url === '/fixture/segment.mp4') {
      res.end('segment bytes');
    } else if (req.url === '/fixture/unsafe.m3u8') {
      res.end('#EXTM3U\nrtsp://placeholder:placeholder@camera.invalid/private\n');
    } else if (req.url === '/fixture/redirect.m3u8') {
      res.writeHead(302, { Location: 'http://camera.invalid/index.m3u8' }).end();
    } else if (req.url === '/fixture/session.m3u8') {
      res.writeHead(302, { Location: '/fixture/session.m3u8?cookieCheck=1' }).end();
    } else if (req.url === '/fixture/session.m3u8?cookieCheck=1') {
      res.end('#EXTM3U\n#EXTINF:1,\nsegment.mp4?session=' + session + '\n');
    } else {
      res.writeHead(404).end();
    }
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');

  return {
    relayPassword,
    takeOffline: () => { online = false; },
    port: upstream.address().port,
    close: () => new Promise((resolve) => upstream.close(resolve)),
    async verify(url, administrator) {
      const route = url + '/api/cameras/demo/';
      const direct = 'http://127.0.0.1:' + upstream.address().port + '/fixture/';
      const headers = { Cookie: administrator };
      assert.equal((await fetch(direct + 'index.m3u8')).status, 401);
      assert.equal((await fetch(direct + 'segment.mp4', { headers })).status, 401);
      assert.equal((await fetch(route + 'index.m3u8')).status, 401);
      assert.equal((await fetch(route + 'segment.mp4')).status, 401);
      const login = { username: 'camera-viewer', password: crypto.randomUUID() };
      assert.equal((await fetch(url + '/api/auth/accounts', {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...login, role: 'viewer' }),
      })).status, 201);
      const viewer = await fetch(url + '/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(login),
      });
      assert.equal(viewer.status, 204);
      const denied = { Cookie: viewer.headers.get('set-cookie').split(';')[0] };
      assert.equal((await fetch(route + 'index.m3u8', { headers: denied })).status, 403);
      assert.equal((await fetch(route + 'segment.mp4', { headers: denied })).status, 403);
      assert.deepEqual(requests, []);

      const manifest = await fetch(route + 'index.m3u8', { headers });
      assert.equal(manifest.status, 200);
      assert.equal(manifest.headers.get('cache-control'), 'private, no-store');
      assert.equal(manifest.headers.get('cross-origin-resource-policy'), 'same-origin');
      assert.match(await manifest.text(), /segment\.mp4/);
      assert.equal(await (await fetch(route + 'segment.mp4', { headers })).text(), 'segment bytes');
      const unsafe = await fetch(route + 'unsafe.m3u8', { headers });
      assert.equal(unsafe.status, 502);
      assert.equal(await unsafe.text(), '');
      const redirect = await fetch(route + 'redirect.m3u8', { headers });
      assert.equal(redirect.status, 503);
      assert.equal(redirect.headers.get('location'), null);
      const sessionManifest = await fetch(route + 'session.m3u8', { headers });
      assert.equal(sessionManifest.status, 200);
      assert.equal(sessionManifest.url, route + 'session.m3u8?cookieCheck=1');
      assert.match(await sessionManifest.text(), /segment\.mp4\?session=/);
      assert.equal((await fetch(route + 'session.m3u8?notAllowed=anything', { headers })).status, 404);
      assert.equal((await fetch(route + 'offline.m3u8', { headers })).status, 503);
      assert.equal((await fetch(url + '/api/cameras/unknown/index.m3u8', { headers })).status, 404);
      console.log('PASS: graphics-and-video / HLS authorization, relative playlist and credential isolation');
      return denied.Cookie;
    },
  };
}
