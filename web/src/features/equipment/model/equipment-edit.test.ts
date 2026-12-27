import { describe, expect, it } from 'vitest';
import { emptyAlarm } from './point-draft';
import { type Equipment, type Point } from './equipment';
import {
  newEquipment,
  runPointCandidates,
  subsystemChange,
} from './equipment-edit';
import { stateText } from './point-state-text';

const equipment = {
  id: 'e1',
  name: '泵浦',
  subsystemId: 'fire',
  pageId: 'b1',
} as Equipment;
const bit = {
  id: 'p1',
  writable: false,
  decode: { kind: 'bit' },
  alarm: emptyAlarm,
  offText: '停止',
  onText: '運轉',
  unit: '',
} as unknown as Point;

describe('設備新增與修改', () => {
  it('水表用水表圖示，其他依子系統', () => {
    const meter = (kind: 'water' | 'electric') =>
      newEquipment('e2', {
        name: '表',
        subsystemId: 'energy',
        pageId: '',
        meter: { kind, moduleId: 'm' },
      }).icon;
    expect(meter('water')).toBe('waterMeter');
    expect(meter('electric')).toBe('meter');
  });

  it('可寫入的點位不能當狀態點', () => {
    expect(runPointCandidates([bit, { ...bit, writable: true }])).toEqual([
      bit,
    ]);
  });

  it('換子系統時改到第一個頁面，不分頁的清空', () => {
    const pages = () => [{ id: 'r1' }];
    expect(subsystemChange(equipment, 'access', pages)).toEqual({
      subsystemId: 'access',
      pageId: 'r1',
    });
    expect(subsystemChange(equipment, 'energy', pages).pageId).toBe('');
    expect(subsystemChange(equipment, 'access', () => []).pageId).toBe('b1');
  });

  it('數位點位的狀態文字為兩態文字', () => {
    expect(stateText(bit)).toBe('停止／運轉');
  });
});
