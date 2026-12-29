import assert from 'node:assert/strict';

/** 沒有標示 `seconds` 的情境以此估計。 */
const defaultSeconds = 10;

/** 解析 `SCADA_BDD_SHARD`（例如 `2/4`）；未設定為全部。 */
export function parseShard(value) {
  if (!value) return { index: 1, total: 1 };
  const [, index, total] = /^(\d+)\/(\d+)$/.exec(value)?.map(Number) ?? [];
  assert.ok(index >= 1 && index <= total, `SCADA_BDD_SHARD 須為「第幾組/總組數」，收到 ${value}`);
  return { index, total };
}

/**
 * 取出某一組要執行的情境，維持原本順序。同一檔案的情境與 `needs` 標明的相依情境必在同一組；
 * 其餘依估計秒數由大到小放進目前最輕的一組，因此每次分組結果相同。
 */
export function selectShard(scenarios, { index, total }) {
  const groups = new Map(scenarios.map(item => [item, new Set([item])]));
  const join = (one, other) => {
    const merged = new Set([...groups.get(one), ...groups.get(other)]);
    for (const item of merged) groups.set(item, merged);
  };
  const byFile = new Map();
  for (const item of scenarios) {
    if (byFile.has(item.file)) join(byFile.get(item.file), item);
    else byFile.set(item.file, item);
    for (const name of item.needs ?? []) {
      const needed = scenarios.find(other => other.name === name);
      assert.ok(needed, `${item.file}: needs 的情境「${name}」不存在`);
      join(needed, item);
    }
  }
  const weigh = group => [...group].reduce((sum, item) => sum + (item.seconds ?? defaultSeconds), 0);
  const shards = Array.from({ length: total }, () => ({ seconds: 0, items: new Set() }));
  const ordered = [...new Set(groups.values())].map(group => ({ group, seconds: weigh(group) }))
    .sort((a, b) => b.seconds - a.seconds);
  for (const { group, seconds } of ordered) {
    const lightest = shards.reduce((best, shard) => (shard.seconds < best.seconds ? shard : best));
    lightest.seconds += seconds;
    for (const item of group) lightest.items.add(item);
  }
  return scenarios.filter(item => shards[index - 1].items.has(item));
}
