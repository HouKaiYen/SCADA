import { expect, it } from 'vitest';
import { parseShard, selectShard } from './bdd-shards.mjs';

const item = (name, order, extra = {}) => ({ name, order, file: `${name}.mjs`, ...extra });
const names = list => list.map(entry => entry.name);
const all = (list, total) => Array.from({ length: total }, (_, index) => selectShard(list, { index: index + 1, total }));

it('每個情境剛好分到一組，組內維持原本順序', () => {
  const list = [1, 2, 3, 4, 5, 6, 7].map(order => item(`s${order}`, order));
  const shards = all(list, 3);
  expect(shards.flat().map(entry => entry.name).sort()).toEqual(names(list).sort());
  for (const shard of shards) expect(shard.map(entry => entry.order)).toEqual(shard.map(entry => entry.order).sort((a, b) => a - b));
  expect(all(list, 3)).toEqual(shards);
});

it('同一檔案與 needs 標明的情境留在同一組', () => {
  const list = [
    item('準備', 1, { file: 'a.mjs' }), item('b', 2), item('c', 3), item('後續', 4, { file: 'a.mjs' }),
    item('d', 5, { needs: ['b'] }), item('e', 6, { needs: ['d'] }),
  ];
  const home = name => all(list, 3).findIndex(shard => names(shard).includes(name));
  expect(home('後續')).toBe(home('準備'));
  expect([home('d'), home('e')]).toEqual([home('b'), home('b')]);
});

it('依估計秒數平均分配', () => {
  const list = [item('慢', 1, { seconds: 100 }), ...[2, 3, 4, 5].map(order => item(`快${order}`, order, { seconds: 25 }))];
  expect(all(list, 2).map(names)).toEqual([['慢'], ['快2', '快3', '快4', '快5']]);
});

it('needs 寫錯名稱或分組格式不對時立即失敗', () => {
  expect(() => selectShard([item('a', 1, { needs: ['沒有'] })], { index: 1, total: 1 })).toThrow(/沒有/);
  expect(parseShard('2/4')).toEqual({ index: 2, total: 4 });
  expect(parseShard(undefined)).toEqual({ index: 1, total: 1 });
  for (const wrong of ['0/4', '5/4', 'x', '1/']) expect(() => parseShard(wrong)).toThrow();
});
