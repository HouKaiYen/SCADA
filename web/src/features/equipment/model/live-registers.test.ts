import { describe, expect, it } from 'vitest';
import type { SegmentReading } from '@/features/communication';
import {
  liveState,
  registerFields,
  restoreLive,
  sampleTexts,
} from './live-registers';

const value = (offset: number, raw: number, at = 1000): SegmentReading => ({
  offset,
  reading: { value: raw },
  at,
});
const fault = (
  offset: number,
  kind: 'offline' | 'notCreated',
): SegmentReading => ({ offset, reading: { fault: { kind } }, at: 0 });

const readings = [
  value(6, 0x4369),
  value(7, 0x8000, 2000),
  fault(8, 'notCreated'),
  {
    offset: 9,
    reading: { fault: { kind: 'exception', code: 2 } },
    at: 1000,
  } as const,
];
const fields = (manual = {}, rows: SegmentReading[] | undefined = readings) =>
  registerFields('holdingRegister', 6, rows, manual);

describe('即時讀值帶入讀值欄位', () => {
  it('有讀值的欄位帶入原始暫存器值，其他保留範例值並標示原因', () => {
    expect(fields().map((field) => field.text)).toEqual([
      '0x4369',
      '0x8000',
      sampleTexts[2],
      sampleTexts[3],
    ]);
    expect(fields().map((field) => field.reason)).toEqual([
      undefined,
      undefined,
      '40009 未建立',
      '40010 例外碼 02 位址不存在',
    ]);
  });

  it('手動修改的欄位不被新讀值覆蓋，其他欄位更新', () => {
    const next = [value(6, 1), value(7, 2)];
    expect(
      fields({ 0: '0x4148' }, next)
        .slice(0, 2)
        .map((field) => field.text),
    ).toEqual(['0x4148', '0x0002']);
  });

  it('帶入即時讀值只清除有現場值欄位的手動輸入', () => {
    expect(restoreLive({ 0: '5', 2: '7' }, fields({ 0: '5', 2: '7' }))).toEqual(
      { 2: '7' },
    );
  });

  it('尚未取得讀值時為範例值', () => {
    const pending = registerFields('holdingRegister', 6, undefined, {});
    expect(pending.map((field) => field.text)).toEqual(sampleTexts);
  });
});

describe('即時讀值的整體狀態', () => {
  it('任一欄位有讀值時取最新的讀取時間', () => {
    expect(liveState(readings)).toEqual({ readAt: 2000 });
  });

  it('全部沒有讀值時說明原因，未建立以外的原因優先', () => {
    expect(liveState([fault(6, 'notCreated'), fault(7, 'offline')])).toEqual({
      unavailable: '模組離線',
    });
    expect(liveState([fault(6, 'notCreated')])).toEqual({
      unavailable: '未建立',
    });
  });
});
