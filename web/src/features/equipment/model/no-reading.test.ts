import { describe, expect, it } from 'vitest';
import { emptyAlarm } from './point-draft';
import { type Point } from './equipment';
import { noReadingReason, noReadingText } from './no-reading';

const point = (overrides: Partial<Point> = {}): Point => ({
  id: 'p',
  addressId: 'a',
  equipmentId: 'e',
  pointName: '測試',
  writable: false,
  decode: { kind: 'bit' },
  offText: '正常',
  onText: '故障',
  unit: '',
  alarm: emptyAlarm,
  ...overrides,
});

const base = { hasAddress: true, online: true, live: {} };

describe('noReadingReason', () => {
  it('有讀值時沒有原因（含讀值為 0）', () => {
    expect(noReadingReason(point(), { ...base, live: { p: 0 } })).toBe(
      undefined,
    );
  });

  it('數值點位可取起始位址的讀值', () => {
    expect(
      noReadingReason(point({ decode: { kind: 'number' } as never }), {
        ...base,
        live: { a: 12 },
      }),
    ).toBe(undefined);
  });

  it('沒有通訊位址時為通訊位址未建立', () => {
    expect(noReadingReason(point(), { ...base, hasAddress: false })).toBe(
      '通訊位址未建立',
    );
  });

  it('模組離線時為模組離線', () => {
    expect(noReadingReason(point(), { ...base, online: false })).toBe(
      '模組離線',
    );
  });

  it('位址已建立且在線但沒有讀值時為尚未讀到', () => {
    expect(noReadingReason(point(), base)).toBe('尚未讀到');
  });

  it('沒有位址的優先順序高於離線', () => {
    expect(
      noReadingReason(point(), { ...base, hasAddress: false, online: false }),
    ).toBe('通訊位址未建立');
  });
});

describe('noReadingText', () => {
  it('顯示無讀值與原因', () => {
    expect(noReadingText('模組離線')).toBe('無讀值（模組離線）');
  });
});

describe('noReadingReason 通訊已停用', () => {
  it('點位通訊已停用時為通訊已停用，優先於模組離線與尚未讀到', () => {
    expect(
      noReadingReason(point(), { ...base, online: false, disabled: true }),
    ).toBe('通訊已停用');
    expect(noReadingReason(point(), { ...base, disabled: true })).toBe(
      '通訊已停用',
    );
  });
});
