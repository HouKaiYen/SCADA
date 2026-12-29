import { describe, expect, it } from 'vitest';
import { builtVersion } from './rate-fixtures';
import { bandOf, isOffPeakDay, isSummer } from './tariff-calendar';
import { billOf, plans, type HourUse } from './tariffs';
import { waterBillOf, waterPlans } from './water-tariffs';

const plan = (id: string) => plans.find((item) => item.id === id)!;
const bill = (
  id: string,
  uses: readonly HourUse[],
  contractKw: number | undefined,
  at: number,
) => billOf(plan(id), [builtVersion(id)], uses, contractKw, at);
// 2026/12/23 為週三，12/26 為週六；7/1 為週三，7/4 為週六
const winter = (hour: number, day = 23) => new Date(2026, 11, day, hour);
const summer = (hour: number, day = 1) => new Date(2026, 6, day, hour);
const usage = (time: Date, kwh: number, kw?: number): HourUse => ({
  time: time.getTime(),
  kwh,
  kw,
});
const now = winter(12).getTime();

describe('台電公告的計算範例', () => {
  const july = summer(12).getTime();
  const [peak, half, saturday, off] = [
    summer(17),
    summer(10),
    summer(10, 4),
    summer(3),
  ];
  // 二段式的平日日間全為尖峰
  it.each<[string, number | undefined, [Date, number][], number]>([
    ['lamp-home', undefined, [[off, 800]], 3067],
    ['lamp-home', undefined, [[off, 400]], 1015],
    ['lamp-flat', undefined, [[off, 1800]], 7978],
    [
      'lamp-two',
      undefined,
      [
        [peak, 1200],
        [off, 1000],
      ],
      8535,
    ],
    [
      'lamp-three',
      undefined,
      [
        [peak, 200],
        [half, 1000],
        [off, 1000],
      ],
      8459,
    ],
    [
      'lamp-std-two',
      20,
      [
        [peak, 2000],
        [saturday, 500],
        [off, 1500],
      ],
      20852,
    ],
    [
      'lamp-std-three',
      20,
      [
        [peak, 300],
        [half, 1700],
        [saturday, 500],
        [off, 1500],
      ],
      20552,
    ],
    ['low-flat', 95, [[off, 10000]], 63239],
    [
      'low-two',
      95,
      [
        [peak, 6000],
        [saturday, 1000],
        [off, 4000],
      ],
      67782,
    ],
    [
      'low-three',
      95,
      [
        [peak, 900],
        [half, 5100],
        [saturday, 1000],
        [off, 4000],
      ],
      67032,
    ],
    [
      'high-two',
      150,
      [
        [peak, 15600],
        [saturday, 5000],
        [off, 13000],
      ],
      187920,
    ],
    [
      'high-three',
      500,
      [
        [peak, 10000],
        [half, 15000],
        [saturday, 5000],
        [off, 20000],
      ],
      357050,
    ],
    [
      'ehv-two',
      10000,
      [
        [peak, 160000],
        [saturday, 50000],
        [off, 130000],
      ],
      3628200,
    ],
    [
      'ehv-three',
      10000,
      [
        [peak, 100000],
        [half, 150000],
        [saturday, 50000],
        [off, 200000],
      ],
      4454000,
    ],
  ])('%s（契約 %s 瓩）', (id, contractKw, rows, total) => {
    const result = bill(
      id,
      // 範例沒有超約，需量以 0 表示
      rows.map(([time, kwh]) => usage(time, kwh, 0)),
      contractKw,
      july,
    );
    expect(Math.round(result.total)).toBe(total);
  });
});

describe('季節與時段', () => {
  const standard = { schedule: 'two', saturdayHalf: true } as const;
  const simple = { schedule: 'three', saturdayHalf: false } as const;

  it('表燈與低壓夏月為 6/1～9/30，高壓以上為 5/16～10/15', () => {
    const days = [
      [4, 15],
      [4, 16],
      [5, 1],
      [8, 30],
      [9, 1],
      [9, 15],
      [9, 16],
    ].map(([month, day]) => new Date(2026, month, day));
    expect(days.map((day) => isSummer(day, 'low'))).toEqual([
      false,
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(days.map((day) => isSummer(day, 'high'))).toEqual([
      false,
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
  });

  it('時段依季節與平假日判斷', () => {
    const three = { schedule: 'three', saturdayHalf: true } as const;
    expect(bandOf(winter(10), 'low', standard)).toBe('peak');
    expect(bandOf(winter(12), 'low', standard)).toBe('off');
    expect(bandOf(winter(10), 'low', three)).toBe('half');
    expect(bandOf(summer(17), 'low', three)).toBe('peak');
    expect(bandOf(summer(22), 'low', three)).toBe('half');
    expect(bandOf(summer(8), 'low', three)).toBe('off');
  });

  it('週六日間為週六半尖峰，簡易型與週日為離峰', () => {
    expect(bandOf(winter(10, 26), 'low', standard)).toBe('sat');
    expect(bandOf(winter(12, 26), 'low', standard)).toBe('off');
    expect(bandOf(summer(12, 4), 'low', standard)).toBe('sat');
    expect(bandOf(summer(12, 4), 'low', simple)).toBe('off');
    expect(bandOf(summer(12, 5), 'low', standard)).toBe('off');
  });

  it('台電公告的離峰日含農曆節日與清明', () => {
    const days = (year: number) => {
      const found: string[] = [];
      for (
        let day = new Date(year, 0, 1);
        day.getFullYear() === year;
        day = new Date(year, day.getMonth(), day.getDate() + 1)
      )
        if (isOffPeakDay(day))
          found.push(`${day.getMonth() + 1}/${day.getDate()}`);
      return found;
    };
    expect(days(2026)).toEqual([
      '1/1',
      ...[15, 16, 17, 18, 19, 20, 21, 28].map((day) => `2/${day}`),
      '4/4',
      '4/5',
      '5/1',
      '6/19',
      '9/25',
      '9/28',
      '10/10',
      '10/25',
      '12/25',
    ]);
    // 2028 年清明與兒童節同一天；閏五月不重複計端午節
    expect(days(2028)).toEqual([
      '1/1',
      ...[24, 25, 26, 27, 28, 29, 30].map((day) => `1/${day}`),
      '2/28',
      '4/4',
      '5/1',
      '5/28',
      '9/28',
      '10/3',
      '10/10',
      '10/25',
      '12/25',
    ]);
    expect(bandOf(new Date(2026, 4, 1, 10), 'high', standard)).toBe('off');
  });
});

describe('電價試算', () => {
  it('累進電價分段計算', () => {
    const result = bill('lamp-flat', [usage(winter(1), 400)], 100, now);
    expect(result.energyCharge).toBeCloseTo(330 * 2.28 + 70 * 3.1);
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
      ['sat', 7],
      ['off', 5],
    ]);
    expect(result.energyCharge).toBeCloseTo(20 * 6.37 + 7 * 2.54 + 5 * 2.46);
  });

  it('簡易型超過 2,000 度的部分加計', () => {
    const result = bill('lamp-two', [usage(winter(12), 2300)], undefined, now);
    expect(result.extraCharge).toBeCloseTo(300 * 1.04);
    expect(result.energyCharge).toBeCloseTo(2300 * 1.99 + 300 * 1.04);
  });

  it('超約 10% 以內按契約單價 2 倍，超過部分按 3 倍', () => {
    const result = bill('high-two', [usage(winter(10), 130)], 100, now);
    expect(result.basicCharge).toBeCloseTo(100 * 166.9);
    expect(result.overage).toBeCloseTo((10 * 2 + 20 * 3) * 166.9);
  });

  it('只在離峰超約時用離峰契約單價', () => {
    const uses = [usage(winter(10), 90, 95), usage(winter(12), 90, 115)];
    expect(bill('high-two', uses, 100, now).overage).toBeCloseTo(
      (10 * 2 + 5 * 3) * 33.3,
    );
  });

  it('後面時段扣除前面時段已計的超約瓩數，10% 以總超出量計', () => {
    const uses = [
      usage(winter(10), 90, 105),
      usage(winter(10, 26), 90, 103),
      usage(winter(12), 90, 115),
    ];
    expect(bill('high-two', uses, 100, now).overage).toBeCloseTo(
      5 * 2 * 166.9 + (5 * 2 + 5 * 3) * 33.3,
    );
  });

  it('三段式半尖峰超約用半尖峰契約單價', () => {
    const uses = [usage(summer(10), 90, 105)];
    const at = summer(12).getTime();
    expect(bill('high-three', uses, 100, at).overage).toBeCloseTo(
      5 * 2 * 166.9,
    );
  });

  it('有 15 分鐘需量時以它判斷超約，沒有才以每小時平均估算', () => {
    const over = (kwh: number, kw?: number) =>
      bill('high-two', [usage(winter(10), kwh, kw)], 100, now).overage;
    expect(over(90)).toBe(0);
    expect(over(90, 105)).toBeCloseTo(5 * 2 * 166.9);
    expect(over(130, 95)).toBe(0);
  });

  it('沒有契約容量時不計依容量計收的基本電費與超約', () => {
    const uses = [usage(winter(10), 130)];
    const result = bill('high-two', uses, undefined, now);
    expect([result.basicCharge, result.overage]).toEqual([0, 0]);
    // 每戶計收的部分仍計入
    expect(bill('low-two', uses, undefined, now).basicCharge).toBe(262.5);
  });

  it('高壓 5 月月中換季：單價依日期，基本電費依天數比例', () => {
    const result = bill(
      'high-two',
      [
        usage(new Date(2026, 4, 15, 10), 10),
        usage(new Date(2026, 4, 18, 10), 10),
      ],
      100,
      new Date(2026, 4, 20).getTime(),
    );
    expect(result.energyCharge).toBeCloseTo(10 * 6.37 + 10 * 6.75);
    expect(result.basicCharge).toBeCloseTo(
      ((166.9 * 15 + 223.6 * 16) / 31) * 100,
    );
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
    // 水源保育與回饋費為未稅用水費的 5%，污水下水道使用費每度 5 元
    expect(result.levyCharge).toBeCloseTo(
      (result.usageCharge / 1.05) * 0.05 + 20 * 5,
    );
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
      [usage(on(13), 10, 90), usage(on(16), 20, 105)],
      100,
      at,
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
    // 第一段級距 165 度：前半 165@2.28＋35@3.10，後半 100@3
    expect(result.energyCharge).toBeCloseTo(165 * 2.28 + 35 * 3.1 + 100 * 3);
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
      (result.usageCharge / 1.05) * 0.05 + 8 * 5 + 4 * 6,
    );
  });

  it('跨季節的逐時用量依各自日期取夏月或非夏月單價', () => {
    const result = bill(
      'high-two',
      [
        usage(new Date(2026, 9, 15, 10), 10),
        usage(new Date(2026, 9, 16, 10), 10),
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
