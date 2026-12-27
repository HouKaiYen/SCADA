import { describe, expect, it } from 'vitest';
import { decodeSummary } from './point-decoding';
import { defaultNumber, type NumberDecoding } from './point-draft';

const decode = (values: Partial<NumberDecoding>): NumberDecoding => ({
  ...defaultNumber,
  ...values,
});

describe('decodeSummary', () => {
  it('標示 BCD、無效值與 10 的次方倍率', () => {
    expect(
      decodeSummary(
        decode({
          format: 'bcd16',
          invalidValue: 0xffff,
          multiplierSource: 'x',
          multiplierPower: true,
        }),
      ),
    ).toBe('bcd16｜放大倍率 10^位址｜無效值 0xFFFF');
  });
});
