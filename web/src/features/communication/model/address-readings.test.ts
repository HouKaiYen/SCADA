import { describe, expect, it } from 'vitest';
import type { Address } from './address';
import {
  byteOrders,
  conversionTable,
  faultText,
  readingText,
  type AddressReadings,
} from './address-readings';
import { explainRegisters } from './number-decode';
import {
  defaultConversion,
  isBcd,
  wordsOf,
  type NumberConversion,
} from './register-format';

/** 依解碼方式把工程值反推為依位址順序的暫存器值（換算的反向運算）。 */
function encodeRegisters(value: number, decode: NumberConversion): number[] {
  const count = wordsOf(decode.format);
  const bits = BigInt(16 * count);
  const multiplier = decode.multiplierSource ? 1 : decode.multiplier;
  const raw = value / (Math.pow(10, -decode.decimals) * multiplier);
  let combined: bigint;
  if (decode.format === 'float32') {
    const view = new DataView(new ArrayBuffer(4));
    view.setFloat32(0, raw);
    combined = BigInt(view.getUint32(0));
  } else if (decode.format === 'float64') {
    const view = new DataView(new ArrayBuffer(8));
    view.setFloat64(0, raw);
    combined = view.getBigUint64(0);
  } else if (isBcd(decode.format)) {
    combined = BigInt(`0x${Math.max(0, Math.round(raw))}`);
  } else {
    const integer = BigInt(Math.round(raw));
    combined = integer < 0n ? (1n << bits) + integer : integer;
  }
  combined &= (1n << bits) - 1n;
  let words = Array.from({ length: count }, (_, index) =>
    Number((combined >> BigInt(16 * (count - 1 - index))) & 0xffffn),
  );
  if (decode.lowWordFirst) words = words.reverse();
  if (decode.swapBytes)
    words = words.map((word) => ((word & 0xff) << 8) | (word >> 8));
  return words;
}

const reg = (offset: number, id = `r${offset}`): Address => ({
  id,
  moduleId: 'm',
  area: 'holdingRegister',
  offset,
  note: '',
});

describe('原始值文字', () => {
  it('暫存器以 4 位 16 進位顯示', () => {
    expect(readingText(reg(0), { value: 0x4148 })).toBe('0x4148');
    expect(readingText(reg(0), { value: 7 })).toBe('0x0007');
  });

  it('位元顯示 0 或 1', () => {
    const coil: Address = { ...reg(0), area: 'coil' };
    expect(readingText(coil, { value: 1 })).toBe('1');
  });

  it('BACnet 物件直接顯示讀值', () => {
    const ai: Address = { ...reg(0), area: 'analogInput' };
    expect(readingText(ai, { value: 7.2 })).toBe('7.2');
  });

  it('讀取失敗顯示原因', () => {
    expect(faultText({ kind: 'exception', code: 2 })).toBe(
      '例外碼 02 位址不存在',
    );
    expect(faultText({ kind: 'timeout' })).toBe('逾時未回應');
    expect(faultText({ kind: 'offline' })).toBe('模組離線');
    expect(faultText({ kind: 'disabled' })).toBe('已停用');
    expect(faultText({ kind: 'deviceError' })).toBe('設備回應錯誤');
    // BACnet 的 7.23 以 32 位元浮點數傳回
    expect(
      readingText({ area: 'analogInput' }, { value: 7.230000019073486 }),
    ).toBe('7.23');
  });
});

describe('換算表', () => {
  const addresses = [reg(0), reg(1), reg(2), reg(3)];
  const readings: AddressReadings = {
    r0: { value: 0x4148 },
    r1: { value: 0x0000 },
    r2: { value: 0x0000 },
    r3: { value: 0x0000 },
  };

  it('四種順序組合：原樣、低字組在前、位元組交換、兩者', () => {
    expect(byteOrders.map((item) => item.label)).toEqual([
      '原樣',
      '低字組在前',
      '位元組交換',
      '兩者',
    ]);
  });

  it('自此位址往後取所需暫存器，依各順序換算', () => {
    const table = conversionTable(reg(0), addresses, readings);
    const float32 = table.rows.find((row) => row.format === 'float32');
    expect(float32?.cells[0]).toEqual({ value: 12.5 });
    // 0x4148 位元組交換為 0x4841
    const uint16 = table.rows.find((row) => row.format === 'uint16');
    expect(uint16?.cells[2]).toEqual({ value: 0x4841 });
  });

  it('16 位元型別不適用字組順序', () => {
    const table = conversionTable(reg(0), addresses, readings);
    const int16 = table.rows.find((row) => row.format === 'int16');
    expect(int16?.cells[1]).toEqual({ notApplicable: true });
    expect(int16?.cells[3]).toEqual({ notApplicable: true });
  });

  it('BCD 位數大於 9 時不可判定', () => {
    const table = conversionTable(reg(0), addresses, {
      ...readings,
      r0: { value: 0x12a4 },
    });
    const bcd16 = table.rows.find((row) => row.format === 'bcd16');
    expect(bcd16?.cells[0]).toEqual({ value: undefined });
  });

  it('後續位址未建立時註明缺少的位址', () => {
    const table = conversionTable(reg(2), [reg(2), reg(3)], readings);
    const uint64 = table.rows.find((row) => row.format === 'uint64');
    expect(uint64?.missing).toBe('缺 40005');
    expect(table.rows.find((row) => row.format === 'uint32')?.missing).toBe(
      undefined,
    );
  });

  it('後續位址讀取失敗時註明', () => {
    const table = conversionTable(reg(0), addresses, {
      ...readings,
      r1: { fault: { kind: 'timeout' } },
    });
    expect(table.rows.find((row) => row.format === 'float32')?.missing).toBe(
      '40002 讀取失敗',
    );
  });

  it('標題列出使用到的暫存器', () => {
    const table = conversionTable(reg(0), addresses, readings);
    expect(table.registers).toEqual([
      { ref: '40001', text: '0x4148' },
      { ref: '40002', text: '0x0000' },
      { ref: '40003', text: '0x0000' },
      { ref: '40004', text: '0x0000' },
    ]);
  });
});

describe('由工程值反推暫存器（示範讀值）', () => {
  const cases = [
    { format: 'float32', value: 380.4 },
    { format: 'int16', value: -20 },
    { format: 'int32', value: -200 },
    { format: 'uint32', value: 123456 },
    { format: 'bcd32', value: 123456 },
    { format: 'float64', value: 12.5 },
  ] as const;

  for (const { format, value } of cases)
    for (const order of byteOrders)
      it(`${format}｜${order.label}`, () => {
        const decode = { ...defaultConversion, format, ...order.order };
        const registers = encodeRegisters(value, decode);
        expect(explainRegisters(registers, decode).value).toBeCloseTo(value, 3);
      });

  it('套用小數位與倍率', () => {
    const decode = {
      ...defaultConversion,
      format: 'int16' as const,
      decimals: 1,
    };
    expect(encodeRegisters(25.6, decode)).toEqual([256]);
  });
});
