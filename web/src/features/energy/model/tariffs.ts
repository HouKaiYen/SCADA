/**
 * 台電計價方式的結構（時段、季節、級距）。單價保存在伺服器、由工程人員維護；
 * 內建的示範費率尚未核對台電公告。
 */
import {
  monthPeriods,
  prorated,
  versionAt,
  type RatePeriod,
  type RateVersion,
} from './rate-periods';

export type Band = 'peak' | 'half' | 'off';
export const bandNames: Record<Band, string> = {
  peak: '尖峰',
  half: '半尖峰',
  off: '離峰',
};

/** 計價結構；金額由費率版本提供，項目代碼見 tariff-fields。 */
export type Plan = {
  readonly id: string;
  readonly group: string;
  readonly name: string;
  /** 基本電費：每瓩契約容量每月，或每戶每月 */
  readonly basic: 'kW' | '戶';
  readonly energy:
    | { readonly type: 'flat' }
    /** 每月度數上限（最後一段為 Infinity） */
    | { readonly type: 'tiered'; readonly tiers: readonly number[] }
    | { readonly type: 'tou'; readonly schedule: 'two' | 'three' };
};

const plan = (
  id: string,
  group: string,
  name: string,
  basic: Plan['basic'],
  energy: Plan['energy'],
): Plan => ({ id, group, name, basic, energy });
const two = { type: 'tou', schedule: 'two' } as const;
const three = { type: 'tou', schedule: 'three' } as const;
const lamp = '表燈（營業用）';

export const plans: readonly Plan[] = [
  plan('lamp-flat', lamp, '非時間電價（累進）', '戶', {
    type: 'tiered',
    tiers: [330, 700, 1500, Infinity],
  }),
  plan('lamp-two', lamp, '簡易時間電價二段式', '戶', two),
  plan('lamp-three', lamp, '簡易時間電價三段式', '戶', three),
  plan('low-flat', '低壓電力', '非時間電價', 'kW', { type: 'flat' }),
  plan('low-two', '低壓電力', '二段式時間電價', 'kW', two),
  plan('high-two', '高壓電力', '二段式時間電價', 'kW', two),
  plan('high-three', '高壓電力', '三段式時間電價', 'kW', three),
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

export type Bill = {
  readonly plan: Plan;
  readonly kwh: number;
  readonly energyCharge: number;
  readonly basicCharge: number;
  /** 超約附加費：超出契約 10% 以內按基本電費 2 倍，超過部分 3 倍 */
  readonly overage: number;
  readonly total: number;
  readonly bands: readonly { band: Band; kwh: number; charge: number }[];
  /** 本月採用的費率版本分段 */
  readonly periods: readonly RatePeriod[];
};

const seasonOf = (date: Date) => (isSummer(date) ? 'summer' : 'other');

/**
 * 依一種計價方式試算本月至今的電費；基本電費以整月計。
 * 本月跨費率生效日期時，各小時用量依其日期套用版本，級距與基本電費按版本涵蓋天數比例計。
 */
export function billOf(
  plan: Plan,
  versions: readonly RateVersion[],
  uses: readonly HourUse[],
  /** 契約容量；未設定時不計依容量計收的基本電費與超約 */
  contractKw: number | undefined,
  now: number,
  /** 本月最高的 15 分鐘平均功率；沒有功率資料時以每小時平均估算 */
  maxDemandKw?: number,
): Bill {
  const season = seasonOf(new Date(now));
  const periods = monthPeriods(versions, now);
  const kwh = uses.reduce((sum, { kwh }) => sum + kwh, 0);
  let energyCharge = 0;
  const bands = new Map<Band, { kwh: number; charge: number }>();
  const { energy } = plan;
  if (energy.type === 'tou') {
    for (const use of uses) {
      const at = new Date(use.time);
      const band = bandOf(at, energy.schedule);
      const { rates } = versionAt(versions, at);
      const charge = use.kwh * rates[`${band}.${seasonOf(at)}`];
      const sum = bands.get(band) ?? { kwh: 0, charge: 0 };
      bands.set(band, { kwh: sum.kwh + use.kwh, charge: sum.charge + charge });
      energyCharge += charge;
    }
  } else {
    for (const { version, share } of periods) {
      const used = uses.reduce(
        (sum, use) =>
          versionAt(versions, new Date(use.time)) === version
            ? sum + use.kwh
            : sum,
        0,
      );
      if (energy.type === 'flat') {
        energyCharge += used * version.rates[`energy.${season}`];
        continue;
      }
      let left = used;
      let floor = 0;
      for (const [index, upTo] of energy.tiers.entries()) {
        const part = Math.min(left, upTo * share - floor);
        energyCharge += part * version.rates[`tier${index + 1}.${season}`];
        left -= part;
        floor = upTo * share;
        if (left <= 0) break;
      }
    }
  }
  const basicRate = prorated(periods, `basic.${season}`);
  let basicCharge = plan.basic === 'kW' ? 0 : basicRate;
  let overage = 0;
  if (plan.basic === 'kW' && contractKw !== undefined) {
    basicCharge = basicRate * contractKw;
    const maxKw = maxDemandKw ?? Math.max(0, ...uses.map(({ kwh }) => kwh));
    const excess = Math.max(maxKw - contractKw, 0);
    const within = Math.min(excess, contractKw * 0.1);
    overage = (within * 2 + (excess - within) * 3) * basicRate;
  }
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
    periods,
  };
}
