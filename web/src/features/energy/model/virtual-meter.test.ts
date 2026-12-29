import { describe, expect, it } from 'vitest';
import type { MeterCard } from './meters';
import {
  parseReading,
  virtualCard,
  virtualPlace,
  virtualProblems,
  type VirtualMeter,
} from './virtual-meter';

const card = (
  id: string,
  status: MeterCard['status'],
  power: string,
  energy: string,
): MeterCard => ({
  equipment: { id, name: id, subsystemId: 'energy', pageId: 'f' },
  kind: 'electric',
  status,
  readings: [
    { label: '電壓', value: '380.0', unit: 'V' },
    { label: '功率', value: power, unit: 'kW' },
    { label: '累計電量', value: energy, unit: 'kWh' },
  ],
});

const cards = [
  card('a', '正常', '72.5', '1,000.5'),
  card('b', '正常', '35.2', '2,000.0'),
  card('c', '離線', '—', '—'),
];
const meter = (memberIds: string[]): VirtualMeter => ({
  id: 'v',
  name: '空調',
  memberIds,
});
const reading = (card: MeterCard, label: string) =>
  card.readings.find((item) => item.label === label)?.value;

describe('虛擬電表加總', () => {
  it('說明只寫加總幾顆電表，卡片表頭維持一行', () => {
    expect(virtualPlace(meter(['a', 'b']))).toBe('2 顆電表加總');
  });

  it('只加總功率與累計電量，不含電壓等不能相加的項目', () => {
    const result = virtualCard(meter(['a', 'b']), cards);
    expect(result.readings.map(({ label }) => label)).toEqual([
      '功率',
      '累計電量',
    ]);
    expect(reading(result, '功率')).toBe('107.7');
    expect(reading(result, '累計電量')).toBe('3,000.5');
    expect(result.status).toBe('正常');
  });

  it('離線成員不計入，狀態為部分離線', () => {
    const result = virtualCard(meter(['a', 'c']), cards);
    expect(reading(result, '功率')).toBe('72.5');
    expect(result.status).toBe('部分離線');
  });

  it('全部離線時顯示 —，沒有成員時為未設定', () => {
    const offline = virtualCard(meter(['c']), cards);
    expect(reading(offline, '功率')).toBe('—');
    expect(offline.status).toBe('離線');
    expect(virtualCard(meter([]), cards).status).toBe('未設定');
  });

  it('同一顆電表可同時屬於多個虛擬電表', () => {
    const air = virtualCard(meter(['a']), cards);
    const all = virtualCard({ ...meter(['a', 'b']), id: 'all' }, cards);
    expect(reading(air, '功率')).toBe('72.5');
    expect(reading(all, '功率')).toBe('107.7');
  });

  it('讀值文字轉數字', () => {
    expect(parseReading('1,234.5')).toBe(1234.5);
    expect(parseReading('—')).toBeNaN();
  });
});

describe('虛擬電表顯示項目', () => {
  it('可只顯示功率或累計電量，空白時回報問題', () => {
    const only = virtualCard({ ...meter(['a']), items: ['energy'] }, cards);
    expect(only.readings.map(({ label }) => label)).toEqual(['累計電量']);
    expect(virtualProblems([{ ...meter(['a']), items: [] }], ['a'])).toContain(
      '空調：請至少選一個顯示項目。',
    );
  });
});

describe('虛擬電表驗證', () => {
  const physical = ['a', 'b'];
  it('名稱必填且不重複，至少選一顆電表', () => {
    expect(
      virtualProblems(
        [
          { id: '1', name: ' ', memberIds: [] },
          { id: '2', name: '動力', memberIds: ['a'] },
          { id: '3', name: '動力', memberIds: ['b'] },
        ],
        physical,
      ),
    ).toEqual([
      '第 1 個虛擬電表：請輸入名稱。',
      '第 1 個虛擬電表：請至少選一顆電表。',
      '動力：名稱重複。',
    ]);
  });

  it('成員電表已不存在時要求取消勾選', () => {
    expect(virtualProblems([meter(['gone'])], physical)).toEqual([
      '空調：有電表已不存在，請取消勾選。',
    ]);
  });
});
