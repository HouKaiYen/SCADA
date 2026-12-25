import assert from 'node:assert/strict';

export async function verifyRealtimeNotification(url, session, target, change) {
  const hub = url + '/hubs/realtime';
  const negotiate = hub + '/negotiate?negotiateVersion=1';
  assert.equal((await fetch(negotiate, { method: 'POST' })).status, 401);
  const headers = { Cookie: session };
  const response = await fetch(negotiate, { method: 'POST', headers });
  assert.equal(response.status, 200);
  const negotiation = await response.json();
  assert.ok(negotiation.availableTransports.some(option => option.transport === 'WebSockets'));
  const path = hub + '?id=' + encodeURIComponent(negotiation.connectionToken);
  const poll = () => fetch(path, { headers, signal: AbortSignal.timeout(15000) });
  assert.equal((await poll()).status, 200);
  try {
    const handshake = await fetch(path, {
      method: 'POST', headers, body: JSON.stringify({ protocol: 'json', version: 1 }) + '\x1e',
    });
    assert.equal(handshake.status, 200);
    async function waitForNotification() {
      for (let attempt = 0; attempt < 20; attempt++) {
        const update = await poll();
        assert.equal(update.status, 200);
        for (const frame of (await update.text()).split('\x1e').filter(Boolean)) {
          const message = JSON.parse(frame);
          if (message.type === 1 && message.target === target) {
            assert.deepEqual(message.arguments, []);
            return;
          }
        }
      }
      assert.fail('Did not receive ' + target);
    }
    const results = await Promise.allSettled([waitForNotification(), change()]);
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
    }
    console.log('PASS: realtime / authenticated ' + target + ' notification');
  } finally {
    await fetch(path, { method: 'DELETE', headers });
  }
}
