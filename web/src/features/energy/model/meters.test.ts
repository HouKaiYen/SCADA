import { describe, expect, it } from 'vitest';
import {
  type Equipment,
  type EquipmentData,
  bindMeterItem,
  missingItems,
} from '@/features/equipment';
import { meterCard, meterCards, withDisplay } from './meters';

const water: Equipment = {
  id: 'w1',
  name: '總水表',
  subsystemId: 'energy',
  pageId: '3F',
  meter: { kind: 'water', moduleId: 'wm' },
};
const address = {
  id: 'a0',
  moduleId: 'wm',
  area: 'holdingRegister',
  offset: 0,
  note: '',
} as const;
const [flow] = missingItems(water, []);

function site(online: boolean, bound: boolean): EquipmentData {
  return {
    modules: [{ id: 'wm', connectionId: 'c', name: 'WM', unitId: 1, online }],
    addresses: [address],
    equipment: [water, { ...water, id: 'pump', subsystemId: 'water' }],
    points: bound
      ? [
          bindMeterItem(water, flow, address, {
            format: 'uint16',
            lowWordFirst: false,
          }),
        ]
      : [],
  };
}

describe('能源管理卡片', () => {
  it('只列能源管理的設備，顯示讀值，未綁定的項目標示未設定', () => {
    const cards = meterCards(site(true, true), { a0: 1234.56 }, 'water');
    expect(cards).toHaveLength(1);
    expect(meterCards(site(true, true), {}, 'electric')).toEqual([]);
    expect(cards[0].status).toBe('正常');
    expect(cards[0].readings).toEqual([
      {
        label: '瞬間流量',
        value: '1,234.6',
        unit: 'm³/h',
        amount: 1234.56,
      },
      { label: '累計流量', value: '未設定', unit: '' },
    ]);
  });

  it('預覽時模擬值優先於實際讀值，可模擬離線', () => {
    const data = site(true, true);
    const [{ id }] = data.points;
    const preview = (entry: { value?: string; offline?: boolean }) =>
      meterCard(water, data, { a0: 5 }, { [id]: entry });
    expect(preview({ value: '8' }).readings[0].value).toBe('8.0');
    expect(preview({ value: '' }).readings[0].value).toBe('—');
    expect(preview({ offline: true }).status).toBe('離線');
  });

  it('模組中斷時不顯示數值', () => {
    const [card] = meterCards(site(false, true), { a0: 5 }, 'water');
    expect(card.status).toBe('離線');
    expect(card.readings[0].value).toBe('—');
  });

  it('尚未收到讀值時不以 0 代替', () => {
    expect(meterCards(site(true, true), {}, 'water')[0].readings[0].value).toBe(
      '—',
    );
  });

  it('沒有任何點位時標示未設定', () => {
    expect(meterCards(site(true, false), {}, 'water')[0].status).toBe('未設定');
  });
});

describe('卡片自選顯示項目', () => {
  const labels = (card: ReturnType<typeof meterCard>) =>
    card.readings.map(({ label }) => label);

  it('沒有自選時顯示勾選的項目，自選後只顯示選到的項目且順序固定', () => {
    const data = site(true, true);
    const base = meterCard(water, data, { a0: 1 });
    expect(labels(base)).toEqual(['瞬間流量', '累計流量']);
    const only = withDisplay(base, data, { a0: 1 }, ['volume']);
    expect(labels(only)).toEqual(['累計流量']);
    const both = withDisplay(base, data, { a0: 1 }, ['volume', 'flow']);
    expect(labels(both)).toEqual(['瞬間流量', '累計流量']);
  });

  it('自選顯示不會動到點位綁定', () => {
    const data = site(true, true);
    withDisplay(meterCard(water, data, { a0: 1 }), data, { a0: 1 }, ['volume']);
    expect(data.points).toHaveLength(1);
  });
});
