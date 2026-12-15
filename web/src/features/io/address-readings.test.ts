import { describe, expect, it } from 'vitest';
import { defaultNumber, type IoAddress, type IoData, type IoPoint } from './io';
import {
  byteOrders,
  conversionTable,
  demoAddressReadings,
  encodeRegisters,
  faultText,
  readingText,
  type AddressReadings,
} from './address-readings';
import { explainRegisters } from './number-decode';

const reg = (offset: number, id = `r${offset}`): IoAddress => ({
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
    const coil: IoAddress = { ...reg(0), area: 'coil' };
    expect(readingText(coil, { value: 1 })).toBe('1');
  });

  it('BACnet 物件直接顯示讀值', () => {
    const ai: IoAddress = { ...reg(0), area: 'analogInput' };
    expect(readingText(ai, { value: 7.2 })).toBe('7.2');
  });

  it('讀取失敗顯示原因', () => {
    expect(faultText({ kind: 'exception', code: 2 })).toBe(
      '例外碼 02 位址不存在',
    );
    expect(faultText({ kind: 'timeout' })).toBe('逾時未回應');
    expect(faultText({ kind: 'offline' })).toBe('模組離線');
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
        const decode = { ...defaultNumber, format, ...order.order };
        const registers = encodeRegisters(value, decode);
        expect(explainRegisters(registers, decode).value).toBeCloseTo(value, 3);
      });

  it('套用小數位與倍率', () => {
    const decode = { ...defaultNumber, format: 'int16' as const, decimals: 1 };
    expect(encodeRegisters(25.6, decode)).toEqual([256]);
  });
});

describe('示範讀值', () => {
  const point = (values: Partial<IoPoint>): IoPoint =>
    ({
      id: 'p',
      addressId: 'r0',
      equipmentId: 'e',
      pointName: 'p',
      writable: false,
      decode: { kind: 'bit' },
      offText: '',
      onText: '',
      unit: '',
      alarm: {
        enabled: false,
        condition: 'on',
        threshold: '',
        text: '',
        level: '一般',
      },
      ...values,
    }) as IoPoint;
  const data = (points: IoPoint[], online = true): IoData => ({
    modules: [{ id: 'm', connectionId: 'c', name: 'M', unitId: 1, online }],
    addresses: [reg(0), reg(1), reg(2)],
    equipment: [],
    points,
  });

  it('數值點位依解碼方式寫入各暫存器', () => {
    const readings = demoAddressReadings(
      data([
        point({
          decode: { ...defaultNumber, format: 'float32' },
        }),
      ]),
      { r0: 12.5 },
    );
    expect(readings.r0).toEqual({ value: 0x4148 });
    expect(readings.r1).toEqual({ value: 0 });
  });

  it('同一暫存器的多個位元合併', () => {
    const readings = demoAddressReadings(
      data([
        point({ id: 'a', decode: { kind: 'registerBit', bit: 0 } }),
        point({ id: 'b', decode: { kind: 'registerBit', bit: 3 } }),
      ]),
      { a: 1, b: 1 },
    );
    expect(readings.r0).toEqual({ value: 0b1001 });
  });

  it('模組離線時所有位址為讀取失敗', () => {
    const readings = demoAddressReadings(data([], false), {});
    expect(readings.r2).toEqual({ fault: { kind: 'offline' } });
  });

  it('套用指定的讀取失敗', () => {
    const readings = demoAddressReadings(
      data([]),
      {},
      {
        r2: { kind: 'exception', code: 2 },
      },
    );
    expect(readings.r2).toEqual({ fault: { kind: 'exception', code: 2 } });
  });
});
