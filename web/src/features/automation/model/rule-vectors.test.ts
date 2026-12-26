import { describe, expect, it } from 'vitest';
// 向量放在儲存庫的 tests/，後端測試讀同一份；@/ 別名只涵蓋 src
// eslint-disable-next-line no-restricted-imports
import shared from '../../../../../tests/rule-vectors.json';
import { validate, type RuleGraph } from './rule-graph';

/**
 * 前後端共用的發布檢查向量：後端 RuleVectorTests 讀同一份檔案，兩邊結果必須相同。
 */
describe('共用規則向量', () => {
  it.each(shared.validations)('發布檢查：$name', ({ graph, problems }) => {
    expect(
      validate(graph as unknown as RuleGraph).map((item) => [
        item.nodeId ?? null,
        item.text,
      ]),
    ).toEqual(problems);
  });
});
