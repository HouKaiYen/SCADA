import { historySource } from './history-source';
import { seeded } from './meter-history';
import type { Subject } from './energy-analysis';

/**
 * 台電計價方式（示範費率）。單價與時段參考第三方整理的台電電價表，
 * 尚未核對台電公告；正式版由工程人員維護費率與生效日期。
 */
export type Band = 'peak' | 'half' | 'off';
export const bandNames: Record<Band, string> = {
  peak: '尖峰',
  half: '半尖峰',
  off: '離峰',
};

type Seasonal = { readonly summer: number; readonly other: number };

export type Plan = {
  readonly id: string;
  readonly group: string;
  readonly name: string;
  /** 基本電費：每瓩契約容量每月，或每戶每月 */
  readonly basic: { readonly per: 'kW' | '戶'; readonly rate: Seasonal };
  readonly energy:
    | { readonly type: 'flat'; readonly rate: Seasonal }
    | {
        readonly type: 'tiered';
        /** 每月度數上限（最後一段為 Infinity）與單價 */
        readonly tiers: readonly { upTo: number; rate: Seasonal }[];
      }
    | {
        readonly type: 'tou';
        readonly schedule: 'two' | 'three';
        readonly rate: Partial<Record<Band, Seasonal>>;
      };
};

const s = (summer: number, other: number): Seasonal => ({ summer, other });

export const plans: readonly Plan[] = [
  {
    id: 'lamp-flat',
    group: '表燈（營業用）',
    name: '非時間電價（累進）',
    basic: { per: '戶', rate: s(0, 0) },
    energy: {
      type: 'tiered',
      tiers: [
        { upTo: 330, rate: s(3.16, 2.71) },
        { upTo: 700, rate: s(4.07, 3.41) },
        { upTo: 1500, rate: s(5.43, 4.52) },
        { upTo: Infinity, rate: s(7.33, 6.11) },
      ],
    },
  },
  {
    id: 'lamp-two',
    group: '表燈（營業用）',
    name: '簡易時間電價二段式',
    basic: { per: '戶', rate: s(75, 75) },
    energy: {
      type: 'tou',
      schedule: 'two',
      rate: { peak: s(5.16, 4.93), off: s(2.06, 1.99) },
    },
  },
  {
    id: 'lamp-three',
    group: '表燈（營業用）',
    name: '簡易時間電價三段式',
    basic: { per: '戶', rate: s(75, 75) },
    energy: {
      type: 'tou',
      schedule: 'three',
      rate: {
        peak: s(7.13, 4.48),
        half: s(4.69, 4.48),
        off: s(2.06, 1.99),
      },
    },
  },
  {
    id: 'low-flat',
    group: '低壓電力',
    name: '非時間電價',
    basic: { per: 'kW', rate: s(236.2, 173.2) },
    energy: { type: 'flat', rate: s(4.08, 3.85) },
  },
  {
    id: 'low-two',
    group: '低壓電力',
    name: '二段式時間電價',
    basic: { per: 'kW', rate: s(236.2, 173.2) },
    energy: {
      type: 'tou',
      schedule: 'two',
      rate: { peak: s(5.05, 4.82), off: s(2.18, 2.07) },
    },
  },
  {
    id: 'high-two',
    group: '高壓電力',
    name: '二段式時間電價',
    basic: { per: 'kW', rate: s(223.6, 166.9) },
    energy: {
      type: 'tou',
      schedule: 'two',
      rate: { peak: s(6.75, 6.37), off: s(2.71, 2.46) },
    },
  },
  {
    id: 'high-three',
    group: '高壓電力',
    name: '三段式時間電價',
    basic: { per: 'kW', rate: s(223.6, 166.9) },
    energy: {
      type: 'tou',
      schedule: 'three',
      rate: {
        peak: s(9.39, 5.47),
        half: s(5.85, 5.47),
        off: s(2.53, 2.32),
      },
    },
  },
];

/** 夏月：6/1～9/30（示範簡化）。 */
export const isSummer = (date: Date) => {
  const month = date.getMonth() + 1;
  return month >= 6 && month <= 9;
};

/** 時段：週六日全日離峰（示範簡化）。 */
export function bandOf(date: Date, schedule: 'two' | 'three'): Band {
  const day = date.getDay();
  const hour = date.getHours();
  if (day === 0 || day === 6) return 'off';
  const summer = isSummer(date);
  if (schedule === 'two') {
    const peak = summer ? hour >= 9 : (hour >= 6 && hour < 11) || hour >= 14;
    return peak ? 'peak' : 'off';
  }
  if (summer) {
    if (hour >= 16 && hour < 22) return 'peak';
    return hour >= 9 ? 'half' : 'off';
  }
  return (hour >= 6 && hour < 11) || hour >= 14 ? 'half' : 'off';
}

export type HourUse = { readonly time: number; readonly kwh: number };

const hour = 3_600_000;

/**
 * 計費電表本月至今每小時用電（示範數據）：以近 24 小時曲線為每日樣板，
 * 每天加上小幅變化，週末打六折。
 */
export function monthToDate(subject: Subject, now: number): HourUse[] {
  const profile = historySource(subject.card, subject.members)('day', now);
  const byHour = new Map(
    profile.map(({ time, value }) => [new Date(time).getHours(), value]),
  );
  const start = new Date(now);
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const result: HourUse[] = [];
  for (let time = start.getTime(); time < now; time += hour) {
    const date = new Date(time);
    const random = seeded(`${subject.id}/${date.toDateString()}`);
    const weekend = date.getDay() === 0 || date.getDay() === 6 ? 0.6 : 1;
    const kw =
      (byHour.get(date.getHours()) ?? 0) * weekend * (0.9 + random() * 0.2);
    const elapsed = Math.min((now - time) / hour, 1);
    result.push({ time, kwh: kw * elapsed });
  }
  return result;
}

export type Bill = {
  readonly plan: Plan;
  readonly kwh: number;
  readonly energyCharge: number;
  readonly basicCharge: number;
  /** 超約附加費：超出契約 10% 以內按基本電費 2 倍，超過部分 3 倍 */
  readonly overage: number;
  readonly total: number;
  readonly bands: readonly { band: Band; kwh: number; charge: number }[];
};

const seasonal = (rate: Seasonal, date: Date) =>
  isSummer(date) ? rate.summer : rate.other;

/** 依一種計價方式試算本月至今的電費；基本電費以整月計。 */
export function billOf(
  plan: Plan,
  uses: readonly HourUse[],
  contractKw: number,
  now: number,
): Bill {
  const date = new Date(now);
  const kwh = uses.reduce((sum, { kwh }) => sum + kwh, 0);
  let energyCharge = 0;
  const bands = new Map<Band, { kwh: number; charge: number }>();
  const { energy } = plan;
  if (energy.type === 'flat') {
    energyCharge = kwh * seasonal(energy.rate, date);
  } else if (energy.type === 'tiered') {
    let left = kwh;
    let floor = 0;
    for (const { upTo, rate } of energy.tiers) {
      const part = Math.min(left, upTo - floor);
      energyCharge += part * seasonal(rate, date);
      left -= part;
      floor = upTo;
      if (left <= 0) break;
    }
  } else {
    for (const use of uses) {
      const at = new Date(use.time);
      const band = bandOf(at, energy.schedule);
      const rate = energy.rate[band] ?? energy.rate.half ?? energy.rate.off!;
      const charge = use.kwh * seasonal(rate, at);
      const sum = bands.get(band) ?? { kwh: 0, charge: 0 };
      bands.set(band, { kwh: sum.kwh + use.kwh, charge: sum.charge + charge });
      energyCharge += charge;
    }
  }
  const basicRate = seasonal(plan.basic.rate, date);
  const basicCharge =
    plan.basic.per === 'kW' ? basicRate * contractKw : basicRate;
  // 最高需量以每小時平均功率近似
  const maxKw = Math.max(0, ...uses.map(({ kwh }) => kwh));
  const excess = plan.basic.per === 'kW' ? Math.max(maxKw - contractKw, 0) : 0;
  const within = Math.min(excess, contractKw * 0.1);
  const overage = (within * 2 + (excess - within) * 3) * basicRate;
  const total = energyCharge + basicCharge + overage;
  return {
    plan,
    kwh,
    energyCharge,
    basicCharge,
    overage,
    total,
    bands: (['peak', 'half', 'off'] as const)
      .filter((band) => bands.has(band))
      .map((band) => ({ band, ...bands.get(band)! })),
  };
}

/** 工程區選擇的計費電表與要在能源管理顯示的方案。 */
export type TariffSettings = {
  readonly billingId?: string;
  readonly shownPlanIds: readonly string[];
};

const key = 'scada-preview-energy-tariff';

export function loadTariffSettings(): TariffSettings {
  try {
    const value = JSON.parse(
      localStorage.getItem(key) ?? 'null',
    ) as TariffSettings | null;
    if (value && Array.isArray(value.shownPlanIds)) return value;
  } catch {
    // 讀不到就用預設
  }
  return { shownPlanIds: ['high-two', 'high-three'] };
}

export function saveTariffSettings(settings: TariffSettings) {
  localStorage.setItem(key, JSON.stringify(settings));
}
