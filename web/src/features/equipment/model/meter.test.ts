import { describe, expect, it } from 'vitest';
import { copyEquipment } from './equipment-copy';
import type { Area } from '@/features/communication';
import type { Equipment, EquipmentData } from './equipment';
import {
  bindMeterItem,
  chooseMeterAddress,
  defaultMeterModule,
  isMeterAddress,
  missingItems,
  pointRows,
  toggleMeterItem,
} from './meter';

const meter: Equipment = {
  id: 'm1',
  name: '迴路 1',
  subsystemId: 'energy',
  pageId: '3F',
  meter: { kind: 'electric', moduleId: 'pm' },
};
const address = (offset: number, area: Area = 'holdingRegister') => ({
  id: `a${offset}`,
  moduleId: 'pm',
  area,
  offset,
  note: '廠商備註',
});
const data: EquipmentData = {
  modules: [
    { id: 'pm', connectionId: 'c', name: 'PM', unitId: 1, online: true },
  ],
  addresses: [0, 1, 16, 17].map((offset) => address(offset)),
  equipment: [meter],
  points: [],
};
const format = { format: 'float32', lowWordFirst: true } as const;

describe('電表與水表的點位', () => {
  it('電表有七項，水表有兩項', () => {
    expect(missingItems(meter, []).map(({ label }) => label)).toEqual([
      '電壓',
      '電流',
      '功率',
      '頻率',
      '虛功率',
      '功率因數',
      '累計電量',
    ]);
    const water: Equipment = {
      ...meter,
      meter: { kind: 'water', moduleId: 'pm' },
    };
    expect(missingItems(water, []).map(({ label }) => label)).toEqual([
      '瞬間流量',
      '累計流量',
    ]);
  });

  it('選擇位址後以項目名稱與單位建立點位，該項不再列為未設定', () => {
    const [voltage] = missingItems(meter, []);
    const point = bindMeterItem(meter, voltage, address(0), format);
    expect(point).toMatchObject({
      addressId: 'a0',
      equipmentId: 'm1',
      pointName: '電壓',
      unit: 'V',
      writable: false,
      decode: { kind: 'number', ...format },
    });
    expect(missingItems(meter, [point])).not.toContain(voltage);
  });

  it('只能選數值位址', () => {
    expect(isMeterAddress(address(0))).toBe(true);
    expect(isMeterAddress(address(0, 'analogInput'))).toBe(true);
    expect(isMeterAddress(address(0, 'coil'))).toBe(false);
  });

  it('預設選有數值位址的模組，略過只有開關接點的模組', () => {
    const contact = { ...address(0, 'coil'), id: 'c0', moduleId: 'io' };
    expect(
      defaultMeterModule({
        ...data,
        modules: [{ ...data.modules[0], id: 'io' }, ...data.modules],
        addresses: [contact, ...data.addresses],
      }),
    ).toBe('pm');
  });

  it('取消勾選後不需選位址，並移除已綁定的點位；重新勾選又需選擇', () => {
    const [voltage] = missingItems(meter, []);
    const bound = chooseMeterAddress(data, meter, voltage, address(0));
    expect(bound.points).toHaveLength(1);
    const off = toggleMeterItem(bound, meter, 'voltage', false);
    expect(off.points).toEqual([]);
    expect(missingItems(off.equipment[0], off.points)).not.toContain(voltage);
    const on = toggleMeterItem(off, off.equipment[0], 'voltage', true);
    expect(missingItems(on.equipment[0], on.points)).toContain(voltage);
  });

  it('後續項目沿用前一個點位的資料型別', () => {
    const [voltage, current] = missingItems(meter, []);
    const first = bindMeterItem(meter, voltage, address(0), {
      format: 'uint32',
      lowWordFirst: true,
    });
    const next = chooseMeterAddress(
      { ...data, points: [first] },
      meter,
      current,
      address(16),
    );
    expect(next.points[1].decode).toMatchObject({
      format: 'uint32',
      lowWordFirst: true,
    });
  });

  it('更換位址時保留點位與其設定', () => {
    const [voltage] = missingItems(meter, []);
    const bound = chooseMeterAddress(data, meter, voltage, address(0));
    const [before] = bound.points;
    const [after] = chooseMeterAddress(
      bound,
      meter,
      voltage,
      address(16),
    ).points;
    expect(after).toEqual({ ...before, addressId: 'a16' });
  });

  it('點位表固定列出各項目，另外綁定的點位排在後面', () => {
    const [voltage, current] = missingItems(meter, []);
    const bound = bindMeterItem(meter, current, address(0), format);
    const extra = { ...bound, id: 'extra', meterItem: undefined };
    const rows = pointRows(meter, [extra, bound]);
    expect(rows).toHaveLength(8);
    expect(rows[0]).toEqual({ item: voltage, shown: true, point: undefined });
    expect(rows[1].point).toBe(bound);
    expect(rows[7]).toEqual({ point: extra });
  });

  it('複製設備依位移建立下一迴路的電表，項目對應保留', () => {
    const [voltage] = missingItems(meter, []);
    const point = bindMeterItem(meter, voltage, address(0), format);
    let id = 0;
    const copied = copyEquipment(
      { ...data, points: [point] },
      'm1',
      { name: '迴路 2', pageId: '3F', offset: 16 },
      () => `new${id++}`,
    );
    expect(copied.equipment?.meter).toEqual(meter.meter);
    expect(copied.data.points[1]).toMatchObject({
      addressId: 'a16',
      meterItem: 'voltage',
    });
  });
});
