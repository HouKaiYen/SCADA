import { describe, expect, it } from 'vitest';
import { ForbiddenError, NetworkError } from './errors';
import { createQueryClient } from './query-client';

describe('createQueryClient', () => {
  it('讀取只重試連線錯誤，儲存不重試', () => {
    const options = createQueryClient().getDefaultOptions();
    const retry = options.queries?.retry as (
      count: number,
      error: unknown,
    ) => boolean;
    expect(retry(0, new NetworkError())).toBe(true);
    expect(retry(0, new ForbiddenError())).toBe(false);
    expect(options.mutations?.retry).toBe(false);
  });
});
