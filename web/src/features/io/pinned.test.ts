import { expect, it } from 'vitest';
import { canPin, isPinned } from './pinned';

const equipment = (subsystemId: string, pinned?: boolean) => ({
  id: 'e',
  name: '',
  floorId: '3F',
  subsystemId,
  pinned,
});

it('未設定時不顯示在旁邊', () => {
  expect(isPinned(equipment('power'))).toBe(false);
  expect(isPinned(equipment('safety'))).toBe(false);
});

it('每台設備可自行開啟或關閉', () => {
  expect(isPinned(equipment('safety', true))).toBe(true);
  expect(isPinned(equipment('power', false))).toBe(false);
});

it('照明、能源管理與電梯固定列出，不提供選擇', () => {
  expect(
    ['lighting', 'energy', 'elevator'].some((subsystemId) =>
      canPin({ subsystemId }),
    ),
  ).toBe(false);
  expect(isPinned(equipment('lighting', true))).toBe(false);
});

it('消防只有泵浦等設備可選擇，受信總機不在平面圖', () => {
  expect(canPin({ subsystemId: 'fire' })).toBe(true);
  expect(canPin({ subsystemId: 'fire', firePanel: true })).toBe(false);
});
