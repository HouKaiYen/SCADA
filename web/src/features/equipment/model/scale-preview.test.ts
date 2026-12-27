import { describe, expect, it } from 'vitest';
import { defaultNumber } from './point-draft';
import { previewScale } from './scale-preview';

const sources = { decimals: 2, multiplier: 1 };

describe('previewScale', () => {
  it('依固定小數位與倍率試算', () => {
    const decode = { ...defaultNumber, decimals: 1, multiplier: 10 };
    expect(previewScale('0x10', decode, sources).result).toBe(16);
  });

  it('算不出來時說明原因', () => {
    expect(previewScale('abc', defaultNumber, sources).reason).toBe(
      '原始值須為數字或 0x 開頭的 16 進位',
    );
    const invalid = { ...defaultNumber, invalidValue: 0xffff };
    expect(previewScale('0xFFFF', invalid, sources)).toMatchObject({
      result: undefined,
      reason: '等於無效值',
    });
  });
});
