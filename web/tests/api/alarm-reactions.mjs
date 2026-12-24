import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { openSocket } from './page-subscriptions.mjs';

const defaults = [
  { level: '重大', popup: true, sound: 'repeat', jump: true },
  { level: '一般', popup: true, sound: 'once', jump: false },
  { level: '提示', popup: false, sound: 'none', jump: false },
];

// 規格 alarm-reactions：全案場共用、工程人員才能修改、版本衝突與內容錯誤拒絕、列入設定變更。
export async function verifyAlarmReactions(url, administrator) {
  const path = url + '/api/alarm-reactions';
  const json = cookie => ({ Cookie: cookie, 'Content-Type': 'application/json' });
  const read = async cookie => {
    const response = await fetch(path, { headers: { Cookie: cookie } });
    assert.equal(response.status, 200);
    return response.json();
  };
  const save = (cookie, body) => fetch(path, { method: 'PUT', headers: json(cookie), body: JSON.stringify(body) });
  const login = async (username, password, role) => {
    assert.equal((await fetch(url + '/api/accounts', {
      method: 'POST', headers: json(administrator), body: JSON.stringify({ username, password, role }),
    })).status, 201);
    const response = await fetch(url + '/api/sessions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }),
    });
    assert.equal(response.status, 204);
    return response.headers.get('set-cookie').split(';')[0];
  };
  const engineer = await login('reaction-engineer', 'ReactionEngineer2026!', 'engineer');
  const operator = await login('reaction-operator', 'ReactionOperator2026!', 'operator');

  assert.equal((await fetch(path)).status, 401);
  assert.deepEqual(await read(operator), { revision: 0, reactions: defaults }, '尚未修改過是預設值');
  console.log('PASS: alarm-reactions / defaults readable by any signed-in account');

  // 儲存前先連線，才不會漏掉推送
  const watcher = await openSocket(url, operator);
  const pushed = frame => frame.target === 'AlarmReactionsChanged';

  const changed = [defaults[0], { level: '一般', popup: false, sound: 'none', jump: true }, defaults[2]];
  const saved = await save(engineer, { revision: 0, reactions: [...changed].reverse() });
  assert.equal(saved.status, 200);
  const expected = { revision: 1, reactions: changed };
  assert.deepEqual(await saved.json(), expected);
  assert.deepEqual(await read(operator), expected, '另一工作階段讀到相同設定');
  assert.deepEqual((await watcher.wait(pushed)).arguments, []);
  console.log('PASS: alarm-reactions / saved settings shared with other sessions');

  assert.equal((await save(operator, { revision: 1, reactions: defaults })).status, 403);
  assert.equal((await save(engineer, { revision: 0, reactions: defaults })).status, 409, '舊版本');
  for (const [why, body] of [
    ['缺少版本', { reactions: defaults }],
    ['缺少內容', { revision: 1 }],
    ['缺少等級', { revision: 1, reactions: defaults.slice(0, 2) }],
    ['等級重複', { revision: 1, reactions: [...defaults.slice(0, 2), defaults[0]] }],
    ['沒有這個等級', { revision: 1, reactions: [...defaults.slice(0, 2), { ...defaults[2], level: '其他' }] }],
    ['聲音不是可用值', { revision: 1, reactions: [...defaults.slice(0, 2), { ...defaults[2], sound: 'loud' }] }],
    ['缺少欄位', { revision: 1, reactions: [...defaults.slice(0, 2), { level: '提示', sound: 'none' }] }],
    ['空項目', { revision: 1, reactions: [...defaults.slice(0, 2), null] }],
  ]) {
    assert.equal((await save(engineer, body)).status, 400, why);
  }
  assert.deepEqual(await read(engineer), expected, '被拒絕的修改不改變設定');
  console.log('PASS: alarm-reactions / operator 403, stale revision 409 and invalid content 400 keep data');

  const audit = await (await fetch(url + '/api/audit?category=config&limit=200',
    { headers: { Cookie: administrator } })).json();
  const records = audit.filter(event => event.operation === 'alarm.reactions.save');
  for (const outcome of ['200', '400', '403', '409']) {
    assert.ok(records.some(event => event.outcome === outcome), 'audit ' + outcome);
  }
  const success = records.find(event => event.outcome === '200');
  assert.equal(success.actor, 'reaction-engineer');
  assert.ok(Date.parse(success.occurredAt));
  assert.equal(success.targetName, '警報反應');
  console.log('PASS: alarm-reactions / changes listed as configuration records');

  assert.equal((await save(engineer, { revision: 1, reactions: defaults })).status, 200);
  // 推送依序到達：收到成功那次之後不應還有被拒絕請求的推送
  await watcher.wait(pushed);
  await delay(500);
  assert.deepEqual(watcher.messages.filter(pushed), [], '儲存失敗不推送');
  watcher.close();
  console.log('PASS: alarm-reactions / other connections notified only after successful saves');
}

export const scenario = {
  name: 'alarm-reactions',
  order: 380,
  run: async ({ url, administrator }) => {
    await verifyAlarmReactions(url, administrator);
  },
};
