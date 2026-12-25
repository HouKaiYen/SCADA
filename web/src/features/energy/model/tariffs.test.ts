import { describe, expect, it } from 'vitest';
import { builtVersion } from './rate-fixtures';
import { bandOf, billOf, isSummer, plans, type HourUse } from './tariffs';
import { waterBillOf, waterPlans } from './water-tariffs';

const plan = (id: string) => plans.find((item) => item.id === id)!;
const bill = (
  id: string,
  uses: readonly HourUse[],
  contractKw: number | undefined,
  at: number,
  maxDemandKw?: number,
) => billOf(plan(id), [builtVersion(id)], uses, contractKw, at, maxDemandKw);
// 2026/12/23 為週三，12/26 為週六；7/1 為週三
const winter = (hour: number, day = 23) => new Date(2026, 11, day, hour);
const usage = (time: Date, kwh: number): HourUse => ({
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
    const result = bill('lamp-flat', [usage(winter(1), 400)], 100, now);
    expect(result.energyCharge).toBeCloseTo(330 * 2.71 + 70 * 3.41);
    expect(result.basicCharge).toBe(0);
  });

  it('時間電價列出各時段度數，加總等於流動電費', () => {
    const result = bill(
      'high-two',
      [usage(winter(10), 20), usage(winter(12), 5), usage(winter(10, 26), 7)],
      100,
      now,
    );
    expect(result.bands.map(({ band, kwh }) => [band, kwh])).toEqual([
      ['peak', 20],
      ['off', 12],
    ]);
    expect(result.energyCharge).toBeCloseTo(
      result.bands.reduce((sum, { charge }) => sum + charge, 0),
    );
  });

  it('超約 10% 以內按基本電費 2 倍，超過部分按 3 倍', () => {
    const result = bill('high-two', [usage(winter(10), 130)], 100, now);
    const rate = builtVersion('high-two').rates['basic.other'];
    expect(result.basicCharge).toBeCloseTo(100 * rate);
    expect(result.overage).toBeCloseTo((10 * 2 + 20 * 3) * rate);
  });

  it('有 15 分鐘需量時以它判斷超約，沒有才以每小時平均估算', () => {
    const uses = [usage(winter(10), 90)];
    const rate = builtVersion('high-two').rates['basic.other'];
    expect(bill('high-two', uses, 100, now).overage).toBe(0);
    expect(bill('high-two', uses, 100, now, 105).overage).toBeCloseTo(
      5 * 2 * rate,
    );
    expect(
      bill('high-two', [usage(winter(10), 130)], 100, now, 95).overage,
    ).toBe(0);
  });

  it('沒有契約容量時不計依容量計收的基本電費與超約', () => {
    const result = bill('high-two', [usage(winter(10), 130)], undefined, now);
    expect([result.basicCharge, result.overage]).toEqual([0, 0]);
  });
});

describe('水費試算', () => {
  it('用水費累進、基本費依口徑、代徵費用按度數', () => {
    const uses = [usage(winter(1), 15), usage(winter(2), 5)];
    const water = (caliber: number) =>
      waterBillOf(waterPlans[0], [builtVersion('twc')], uses, caliber, now);
    const result = water(75);
    expect(result.usageCharge).toBeCloseTo(10 * 7.35 + 10 * 9.45);
    expect(result.tiers.map(({ m3 }) => m3)).toEqual([10, 10]);
    expect(result.basicCharge).toBe(963.9);
    // 水源保育與回饋費為用水費的 5%，污水下水道使用費每度 5 元
    expect(result.levyCharge).toBeCloseTo(result.usageCharge * 0.05 + 20 * 5);
    expect(water(50).basicCharge).toBe(357);
  });

  it('台水每月 55 度與公告的累進差額算法相同', () => {
    const result = waterBillOf(
      waterPlans[0],
      [builtVersion('twc')],
      [usage(winter(1), 55)],
      20,
      now,
    );
    expect(result.usageCharge).toBeCloseTo(55 * 12.075 - 110.25);
  });

  it('臺北市 20 mm、25 度與公告算例相同，超過 1000 度採第五段', () => {
    const taipei = (m3: number) =>
      waterBillOf(
        waterPlans[1],
        [builtVersion('tpe')],
        [usage(winter(1), m3)],
        20,
        now,
      );
    const small = taipei(25);
    // 公告金額四捨五入到元（134 元）
    expect(small.usageCharge).toBeCloseTo(133.5);
    expect(small.basicCharge).toBe(68);
    expect(small.levyCharge).toBeCloseTo(12.5 + 125);
    expect(taipei(1200).usageCharge).toBeCloseTo(1200 * 20 - 7242);
  });
});

describe('跨生效日期分段', () => {
  // 2026/11 有 30 天，16 日起調價
  const at = new Date(2026, 10, 30, 12).getTime();
  const on = (day: number, hour = 10) => new Date(2026, 10, day, hour);
  const versions = (id: string, changes: Record<string, number>) => [
    builtVersion(id),
    builtVersion(id, '2026-11-16', changes),
  ];

  it('整月只有一個版本時不分段', () => {
    const result = bill('high-two', [usage(on(10), 20)], 100, at);
    expect(result.periods).toMatchObject([
      { firstDay: 1, lastDay: 30, days: 30, share: 1 },
    ]);
    expect(result.basicCharge).toBe(166.9 * 100);
  });

  it('用量依日期套用單價，基本電費與超約依涵蓋天數比例', () => {
    const result = billOf(
      plan('high-two'),
      versions('high-two', { 'peak.other': 7, 'basic.other': 200 }),
      // 11/13 週五、11/16 週一
      [usage(on(13), 10), usage(on(16), 20)],
      100,
      at,
      105,
    );
    expect(result.energyCharge).toBeCloseTo(10 * 6.37 + 20 * 7);
    expect(result.basicCharge).toBeCloseTo(((166.9 + 200) / 2) * 100);
    expect(result.overage).toBeCloseTo(5 * 2 * ((166.9 + 200) / 2));
    expect(
      result.periods.map(({ firstDay, lastDay }) => [firstDay, lastDay]),
    ).toEqual([
      [1, 15],
      [16, 30],
    ]);
  });

  it('累進級距依涵蓋天數比例縮小', () => {
    const result = billOf(
      plan('lamp-flat'),
      versions('lamp-flat', { 'tier1.other': 3 }),
      [usage(on(2), 200), usage(on(20), 100)],
      undefined,
      at,
    );
    // 第一段級距 165 度：前半 165@2.71＋35@3.41，後半 100@3
    expect(result.energyCharge).toBeCloseTo(165 * 2.71 + 35 * 3.41 + 100 * 3);
  });

  it('水費的級距、基本費與代徵費用分段', () => {
    const result = waterBillOf(
      waterPlans[0],
      versions('twc', { tier1: 8, 'basic.50': 300, 'levy.sewage': 6 }),
      [usage(on(2), 8), usage(on(20), 4)],
      50,
      at,
    );
    // 第一段級距各 5 度
    expect(result.tiers.map(({ m3 }) => m3)).toEqual([9, 3]);
    expect(result.usageCharge).toBeCloseTo(5 * 7.35 + 3 * 9.45 + 4 * 8);
    expect(result.basicCharge).toBeCloseTo((357 + 300) / 2);
    expect(result.levyCharge).toBeCloseTo(
      result.usageCharge * 0.05 + 8 * 5 + 4 * 6,
    );
  });

  it('跨季節的逐時用量依各自日期取夏月或非夏月單價', () => {
    const result = bill(
      'high-two',
      [
        usage(new Date(2026, 8, 30, 10), 10),
        usage(new Date(2026, 9, 1, 10), 10),
      ],
      100,
      at,
    );
    expect(result.energyCharge).toBeCloseTo(10 * 6.75 + 10 * 6.37);
  });

  it('早於最早版本的日期沿用最早版本', () => {
    const result = billOf(
      plan('low-flat'),
      [builtVersion('low-flat', '2026-11-16', { 'energy.other': 4 })],
      [usage(on(2), 10)],
      undefined,
      at,
    );
    expect(result.energyCharge).toBeCloseTo(40);
    expect(result.periods).toHaveLength(1);
  });
});
