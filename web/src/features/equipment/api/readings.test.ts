import { beforeEach, expect, test } from 'vitest';
import {
  applyReadingChanges,
  applyReadings,
  disabledPoints,
  liveReadings,
  offlinePoints,
} from './equipment-store';

beforeEach(() => applyReadings({ a: 1, b: 2 }, ['b'], { a: 'v2', b: 'v1' }));

test('推送只套用版本較新的讀值，並更新離線狀態', () => {
  const applied = applyReadingChanges([
    { pointId: 'a', value: 5, online: true, version: 'v1' },
    { pointId: 'b', value: 7, online: true, version: 'v2' },
    { pointId: 'c', value: 9, online: true, version: 'v1' },
  ]);

  expect(applied).toBe(true);
  expect(liveReadings).toEqual({ a: 1, b: 7, c: 9 });
  expect(offlinePoints).toEqual({});
});

test('沒有任何較新的讀值時回傳 false', () => {
  expect(
    applyReadingChanges([
      { pointId: 'a', value: 5, online: true, version: 'v1' },
    ]),
  ).toBe(false);
});

test('通訊中斷的推送清除讀值並標示離線', () => {
  applyReadingChanges([
    { pointId: 'a', value: undefined, online: false, version: 'v3' },
  ]);

  expect(liveReadings).toEqual({ b: 2 });
  expect(offlinePoints).toEqual({ a: true, b: true });
});

test('已停用的推送標示為停用也視為離線，恢復後清除停用', () => {
  applyReadingChanges([
    {
      pointId: 'a',
      value: undefined,
      online: false,
      disabled: true,
      version: 'v3',
    },
  ]);
  expect(offlinePoints).toEqual({ a: true, b: true });
  expect(disabledPoints).toEqual({ a: true });

  applyReadingChanges([
    { pointId: 'a', value: 4, online: true, version: 'v4' },
  ]);
  expect(disabledPoints).toEqual({});
});
