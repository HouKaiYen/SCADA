import { describe, expect, it } from 'vitest';
import { codeLabel, formatCode, parseCode } from './code-radix';

describe('代碼進位', () => {
  it('以十進位保存，16 進位時顯示為大寫', () => {
    expect(formatCode('23', 16)).toBe('17');
    expect(formatCode('63', 16)).toBe('3F');
    expect(formatCode('23', 10)).toBe('23');
  });

  it('16 進位輸入換算為十進位，可加 0x 前綴', () => {
    expect(parseCode('17', 16)).toBe('23');
    expect(parseCode('3f', 16)).toBe('63');
    expect(parseCode('0x3C', 16)).toBe('60');
    expect(parseCode('255', 10)).toBe('255');
  });

  it('輸入不合法時回傳 undefined，清空時為空字串', () => {
    expect(parseCode('G1', 16)).toBeUndefined();
    expect(parseCode('1A', 10)).toBeUndefined();
    expect(parseCode('', 16)).toBe('');
  });

  it('標示代碼時 16 進位加上 0x', () => {
    expect(codeLabel('23', 16)).toBe('0x17');
    expect(codeLabel('23', 10)).toBe('23');
    expect(codeLabel('23')).toBe('23');
  });
});
