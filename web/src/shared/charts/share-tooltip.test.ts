// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { shareTooltip } from './share-tooltip';

describe('圓餅圖提示框', () => {
  it('名稱與單位中的網頁語法只顯示為文字，不會執行', () => {
    const html = shareTooltip(
      {
        name: '<img src=x onerror="alert(1)">',
        value: 1234.56,
        percent: 12.3,
      },
      '<b>度</b>',
    );
    const box = document.createElement('div');
    box.innerHTML = html;
    expect(box.querySelector('img')).toBeNull();
    expect(box.textContent).toBe(
      '<img src=x onerror="alert(1)">1,234.6 <b>度</b>（12.3%）',
    );
  });
});
