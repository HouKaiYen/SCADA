import { describe, expect, it } from 'vitest';
import { mergeOrder } from './card-order';

describe('卡片順序', () => {
  it('儲存水表頁的順序時保留電表頁的順序', () => {
    expect(mergeOrder(['e2', 'w1', 'e1', 'w2'], ['w2', 'w1'])).toEqual([
      'e2',
      'e1',
      'w2',
      'w1',
    ]);
  });
});
