import { describe, expect, it } from 'vitest';
import { pageTitle } from './page-title';

const handle = {
  title: ({ id }: Readonly<Record<string, string | undefined>>) =>
    id === 'hvac' ? '空調' : '找不到頁面',
};

describe('pageTitle', () => {
  it('依網址參數的標題要等案場設定載入，載入前留空而非「找不到頁面」', () => {
    expect(pageTitle(handle, { id: 'hvac' }, false)).toBe('');
    expect(pageTitle(handle, { id: 'hvac' }, true)).toBe('空調');
    expect(pageTitle(handle, { id: 'unknown' }, true)).toBe('找不到頁面');
  });

  it('固定標題與沒有標題的頁面不受載入影響', () => {
    expect(pageTitle({ title: '紀錄' }, {}, false)).toBe('紀錄');
    expect(pageTitle(undefined, {}, true)).toBe('');
  });
});
