import { expect, it } from 'vitest';
import { adoptLatest, carryEdits, saveEach } from './save-each';

type Item = { id: string; name: string; revision: number };
const item = (id: string, revision = 1, name = id): Item => ({
  id,
  name,
  revision,
});
const [a, b, c] = [item('a'), item('b'), item('c')];

/** 記錄送出的順序；fail 的項目被拒絕。 */
function server(fail?: string) {
  const calls: string[] = [];
  const answer = (action: string, target: Item) => {
    calls.push(`${action} ${target.id}`);
    return target.id === fail
      ? Promise.reject(new Error('拒絕'))
      : Promise.resolve({ ...target, revision: target.revision + 1 });
  };
  return {
    calls,
    put: (target: Item) => answer('put', target),
    remove: async (target: Item) => void (await answer('remove', target)),
  };
}

it('儲存途中又修改的項目保留內容並接上新的修訂號，下次才送得出去', async () => {
  const sent = [
    { ...a, name: '甲' },
    { ...b, name: '乙' },
  ];
  const result = await saveEach([a, b, c], sent, server());
  const added = item('n', 0);
  const current = [sent[0], { ...sent[1], name: '乙二' }, added];

  const next = carryEdits(result, sent, current);
  expect(next.items).toEqual([
    { id: 'a', name: '甲', revision: 2 },
    { id: 'b', name: '乙二', revision: 2 },
    added,
  ]);
  const api = server();
  await saveEach(next.base, next.items, api);
  expect(api.calls).toEqual(['put b', 'put n']);
});

it('儲存途中刪除的項目，下次儲存時刪除', async () => {
  const sent = [a, { ...b, name: '乙' }];
  const result = await saveEach([a, b], sent, server());
  const next = carryEdits(result, sent, [sent[1]]);
  const api = server();
  await saveEach(next.base, next.items, api);
  expect(api.calls).toEqual(['remove a']);
});

it('先刪除再儲存有變更的，沒有變更的不送出', async () => {
  const api = server();
  const result = await saveEach([a, b, c], [a, { ...b, name: '改' }], api);
  expect(api.calls).toEqual(['remove c', 'put b']);
  expect(result.failed).toBeUndefined();
  expect(result.base).toEqual([a, { id: 'b', name: '改', revision: 2 }]);
  expect(result.items).toEqual(result.base);
});

it('中途失敗後再儲存只送出剩下的', async () => {
  const edited = [{ ...a, name: '甲' }, { ...b, name: '乙' }, item('n', 0)];
  const first = await saveEach([a, b], edited, server('b'));
  expect(first.failed?.item.id).toBe('b');
  expect(first.items.map(({ name }) => name)).toEqual(['甲', '乙', 'n']);

  const retry = server();
  const second = await saveEach(first.base, first.items, retry);
  expect(retry.calls).toEqual(['put b', 'put n']);
  expect(second.base.map(({ revision }) => revision)).toEqual([2, 2, 1]);
});

it('被別人改過的項目換成最新內容，其他修改保留', async () => {
  const mine = { ...a, name: '我的' };
  const latest = item('b', 5, '別人的');
  const adopted = adoptLatest({ base: [a, b], items: [mine, b] }, 'b', latest);
  expect(adopted).toEqual({ base: [a, latest], items: [mine, latest] });
  expect(
    adoptLatest({ base: [a, b], items: [mine, b] }, 'b', undefined),
  ).toEqual({ base: [a], items: [mine] });
});
