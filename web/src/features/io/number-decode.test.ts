import { describe, expect, it } from 'vitest';
import { decodeSummary, defaultNumber, type NumberDecode } from './io';
import {
  convertAllFormats,
  decodeBcd,
  decodeNumber,
  explainRegisters,
  parseRawValue,
} from './number-decode';

const decode = (values: Partial<NumberDecode>): NumberDecode => ({
  ...defaultNumber,
  ...values,
});

describe('BCD', () => {
  it('每 4 位元為一位十進位數字', () => {
    expect(decodeBcd(0x1234)).toBe(1234);
    expect(decodeBcd(0x0950)).toBe(950);
  });

  it('任一位數大於 9 時不可判定', () => {
    expect(decodeBcd(0x12a4)).toBeUndefined();
  });

  it('資料型別為 bcd16 時解碼後再套用小數位與倍率', () => {
    expect(decodeNumber(0x1234, decode({ format: 'bcd16', decimals: 1 }))).toBe(
      123.4,
    );
  });
});

describe('無效值', () => {
  it('原始值等於無效值時不可判定，例如水表讀到全 FF', () => {
    const water = decode({ format: 'uint32', invalidValue: 0xffffffff });
    expect(decodeNumber(0xffffffff, water)).toBeUndefined();
    expect(decodeNumber(123456, { ...water, decimals: 4 })).toBeCloseTo(
      12.3456,
    );
  });
});

describe('倍率來源', () => {
  it('倍率可取自位址的值，或以該值作為 10 的次方', () => {
    expect(
      decodeNumber(1234, decode({ multiplierSource: 'unit' }), {
        multiplier: 3,
      }),
    ).toBe(3702);
    expect(
      decodeNumber(
        1234,
        decode({
          multiplierSource: 'unit',
          multiplierPower: true,
          decimals: 3,
        }),
        { multiplier: 3 },
      ),
    ).toBe(1234);
  });

  it('小數位取自位址的值，來源不合法時不可判定', () => {
    expect(
      decodeNumber(123456, decode({ decimalsSource: 'dot' }), { decimals: 2 }),
    ).toBe(1234.56);
    expect(
      decodeNumber(123456, decode({ decimalsSource: 'dot' }), {
        decimals: 1.5,
      }),
    ).toBeUndefined();
  });
});

describe('parseRawValue', () => {
  it('接受十進位或 0x 開頭的 16 進位', () => {
    expect(parseRawValue('65535')).toBe(65535);
    expect(parseRawValue('0xFFFF')).toBe(65535);
    expect(parseRawValue('')).toBeUndefined();
    expect(parseRawValue('abc')).toBeUndefined();
  });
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

describe('explainRegisters', () => {
  const last = (registers: number[], values: Partial<NumberDecode>) =>
    explainRegisters(registers, decode(values));

  it('uint16 直接為讀值，套用小數位', () => {
    const result = last([1234], { decimals: 1 });
    expect(result.value).toBe(123.4);
    expect(result.steps.at(-1)?.detail).toBe('1234 × 10^(−1) × 1 ＝ 123.4');
  });

  it('int16 超過 32767 時減 65536 為負數', () => {
    const result = last([65516], { format: 'int16' });
    expect(result.value).toBe(-20);
    expect(result.steps.map((s) => s.detail)).toContain(
      '65516 ≥ 32768，為負數：65516 − 65536 ＝ −20',
    );
  });

  it('uint32 依字組順序組合', () => {
    expect(last([1, 57920], { format: 'uint32' }).value).toBe(123456);
    const low = last([57920, 1], { format: 'uint32', lowWordFirst: true });
    expect(low.value).toBe(123456);
    expect(low.steps.map((s) => s.detail)).toContain(
      '0x0001 0xE240 → 1 × 65536 ＋ 57920 ＝ 123456',
    );
  });

  it('int32 負數', () => {
    expect(last([0xffff, 0xff38], { format: 'int32' }).value).toBe(-200);
  });

  it('float32 依 IEEE 754 拆出符號、指數與尾數', () => {
    const result = last([0x4148, 0x0000], { format: 'float32' });
    expect(result.value).toBe(12.5);
    expect(result.steps.map((s) => s.detail)).toContain(
      '符號 0（正）、指數 130 − 127 ＝ 3、尾數 1.5625 → 1.5625 × 2^3 ＝ 12.5',
    );
  });

  it('64 位元依四個字組組合', () => {
    expect(last([0, 0, 1, 57920], { format: 'uint64' }).value).toBe(123456);
    expect(
      last([0xffff, 0xffff, 0xffff, 0xff38], { format: 'int64' }).value,
    ).toBe(-200);
    expect(last([0x4029, 0, 0, 0], { format: 'float64' }).value).toBe(12.5);
  });

  it('BCD 每 4 位元一位數字，位數大於 9 時不可判定', () => {
    const result = last([0x1234], { format: 'bcd16' });
    expect(result.value).toBe(1234);
    expect(result.steps.map((s) => s.detail)).toContain(
      '0x1234 → 1｜2｜3｜4 ＝ 1234',
    );
    expect(last([0x0012, 0x3456], { format: 'bcd32' }).value).toBe(123456);
    expect(last([0x12a4], { format: 'bcd16' }).value).toBeUndefined();
  });

  it('位元組交換與無效值', () => {
    expect(last([0x3412], { swapBytes: true }).value).toBe(0x1234);
    expect(last([0xffff], { invalidValue: 0xffff }).value).toBeUndefined();
  });
});

describe('convertAllFormats', () => {
  it('同一組讀值依各資料型別換算，套用字組順序與位元組交換', () => {
    const all = convertAllFormats([0x4148, 0x0000, 0x0000, 0x0000], decode({}));
    const value = (format: string) =>
      all.find((item) => item.format === format)?.value;
    expect(all).toHaveLength(10);
    expect(value('uint16')).toBe(16712);
    expect(value('uint32')).toBe(1095237632);
    expect(value('float32')).toBe(12.5);
    expect(value('bcd16')).toBe(4148);
    const low = convertAllFormats(
      [0x0000, 0x4148, 0, 0],
      decode({ lowWordFirst: true }),
    );
    expect(low.find((item) => item.format === 'float32')?.value).toBe(12.5);
  });

  it('不套用小數位、倍率與無效值，只看型別換算', () => {
    const all = convertAllFormats(
      [0xffff, 0xffff, 0xffff, 0xffff],
      decode({ decimals: 2, multiplier: 10, invalidValue: 0xffff }),
    );
    expect(all.find((item) => item.format === 'uint16')?.value).toBe(65535);
    expect(all.find((item) => item.format === 'int16')?.value).toBe(-1);
    expect(all.find((item) => item.format === 'bcd16')?.value).toBeUndefined();
  });
});
