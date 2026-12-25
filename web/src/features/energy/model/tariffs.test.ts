import { describe, expect, it } from 'vitest';
import { bandOf, billOf, isSummer, plans, type HourUse } from './tariffs';
import { waterBillOf, waterPlans } from './water-tariffs';

const plan = (id: string) => plans.find((item) => item.id === id)!;
// 2026/12/23 為週三，12/26 為週六；7/1 為週三
const winter = (hour: number, day = 23) => new Date(2026, 11, day, hour);
const use = (time: Date, kwh: number): HourUse => ({
  time: time.getTime(),
  kwh,
});
const now = winter(12).getTime();

describe('電價試算', () => {
  it('夏月為 6 月到 9 月', () => {
    expect(isSummer(new Date(2026, 5, 1))).toBe(true);
    expect(isSummer(new Date(2026, 8, 30))).toBe(true);
    expect(isSummer(new Date(2026, 9, 1))).toBe(false);
  });

  it('時段依季節與平假日判斷，週末全日離峰', () => {
    expect(bandOf(winter(10), 'two')).toBe('peak');
    expect(bandOf(winter(12), 'two')).toBe('off');
    expect(bandOf(winter(10), 'three')).toBe('half');
    expect(bandOf(winter(10, 26), 'two')).toBe('off');
    expect(bandOf(new Date(2026, 6, 1, 17), 'three')).toBe('peak');
    expect(bandOf(new Date(2026, 6, 1, 10), 'three')).toBe('half');
  });

  it('累進電價分段計算', () => {
    const bill = billOf(plan('lamp-flat'), [use(winter(1), 400)], 100, now);
    expect(bill.energyCharge).toBeCloseTo(330 * 2.71 + 70 * 3.41);
    expect(bill.basicCharge).toBe(0);
  });

  it('時間電價列出各時段度數，加總等於流動電費', () => {
    const bill = billOf(
      plan('high-two'),
      [use(winter(10), 20), use(winter(12), 5), use(winter(10, 26), 7)],
      100,
      now,
    );
    expect(bill.bands.map(({ band, kwh }) => [band, kwh])).toEqual([
      ['peak', 20],
      ['off', 12],
    ]);
    expect(bill.energyCharge).toBeCloseTo(
      bill.bands.reduce((sum, { charge }) => sum + charge, 0),
    );
  });

  it('超約 10% 以內按基本電費 2 倍，超過部分按 3 倍', () => {
    const bill = billOf(plan('high-two'), [use(winter(10), 130)], 100, now);
    const rate = plan('high-two').basic.rate.other;
    expect(bill.basicCharge).toBeCloseTo(100 * rate);
    expect(bill.overage).toBeCloseTo((10 * 2 + 20 * 3) * rate);
  });

  it('有 15 分鐘需量時以它判斷超約，沒有才以每小時平均估算', () => {
    const uses = [use(winter(10), 90)];
    const rate = plan('high-two').basic.rate.other;
    expect(billOf(plan('high-two'), uses, 100, now).overage).toBe(0);
    expect(billOf(plan('high-two'), uses, 100, now, 105).overage).toBeCloseTo(
      5 * 2 * rate,
    );
    expect(
      billOf(plan('high-two'), [use(winter(10), 130)], 100, now, 95).overage,
    ).toBe(0);
  });

  it('沒有契約容量時不計依容量計收的基本電費與超約', () => {
    const bill = billOf(
      plan('high-two'),
      [use(winter(10), 130)],
      undefined,
      now,
    );
    expect([bill.basicCharge, bill.overage]).toEqual([0, 0]);
  });
});

describe('水費試算', () => {
  it('用水費累進、基本費依口徑、代徵費用按度數', () => {
    const uses = [use(winter(1), 15), use(winter(2), 5)];
    const bill = waterBillOf(waterPlans[0], uses, 75);
    expect(bill.usageCharge).toBeCloseTo(10 * 7.35 + 10 * 9.45);
    expect(bill.tiers.map(({ m3 }) => m3)).toEqual([10, 10]);
    expect(bill.basicCharge).toBe(680);
    expect(bill.levyCharge).toBeCloseTo(20 * 5.5);
    expect(waterBillOf(waterPlans[0], uses, 50).basicCharge).toBe(272);
  });
});
