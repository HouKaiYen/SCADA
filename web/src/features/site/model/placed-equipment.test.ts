import { describe, expect, it } from 'vitest';
import { displacedEquipment, type Placement } from './placed-equipment';

const ahu = { id: 'ahu', name: 'AHU-01', subsystemId: 'hvac', floorId: 'B1' };
const fan = { id: 'fan', name: 'FCU-02', subsystemId: 'hvac', floorId: '1F' };
const light = {
  id: 'light',
  name: 'L-01',
  subsystemId: 'lighting',
  floorId: 'B1',
};
const all = [ahu, fan, light];

const saved: Placement = {
  enabled: { hvac: true, lighting: true },
  subsystemFloors: { hvac: ['B1', '1F'], lighting: ['B1', '1F'] },
};

describe('子系統及頁面變更保護設備', () => {
  it('取消仍有設備的頁面時只列出該子系統該頁面的設備', () => {
    const next = {
      ...saved,
      subsystemFloors: { ...saved.subsystemFloors, hvac: ['1F'] },
    };
    expect(displacedEquipment(all, saved, next)).toEqual([
      { equipment: ahu, reason: 'floor' },
    ]);
  });

  it('停用子系統時列出它的所有設備', () => {
    const next = { ...saved, enabled: { ...saved.enabled, hvac: false } };
    expect(displacedEquipment(all, saved, next)).toEqual([
      { equipment: ahu, reason: 'subsystem' },
      { equipment: fan, reason: 'subsystem' },
    ]);
  });

  it('取消沒有設備的頁面可以儲存', () => {
    const next = {
      ...saved,
      subsystemFloors: { ...saved.subsystemFloors, lighting: ['B1'] },
    };
    expect(displacedEquipment(all, saved, next)).toEqual([]);
  });

  it('原本就未啟用或未配置的設備不擋其他變更', () => {
    const legacy: Placement = {
      enabled: { hvac: false, lighting: true },
      subsystemFloors: { hvac: ['B1', '1F'], lighting: ['1F'] },
    };
    expect(displacedEquipment(all, legacy, legacy)).toEqual([]);
  });
});
