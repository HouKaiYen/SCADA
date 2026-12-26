/**
 * 台電計價方式的結構（供電別、時段、級距）與試算。單價保存在伺服器、由工程人員維護；
 * 內建金額取自台電 114/10/01 起實施的電價表。
 */
import {
  monthPeriods,
  versionAt,
  type RatePeriod,
  type RateVersion,
} from './rate-periods';
import {
  bandOf,
  bands,
  seasonOf,
  type Band,
  type Schedule,
  type Season,
  type Supply,
} from './tariff-calendar';

/** 計價結構；金額由費率版本提供，項目代碼見 tariff-fields。 */
export type Plan = {
  readonly id: string;
  readonly group: string;
  readonly name: string;
  readonly supply: Supply;
  /** 基本電費 basic：每瓩契約容量每月、每戶每月，或沒有基本電費 */
  readonly basic: 'kW' | '戶' | null;
  /** 依契約容量計收之外，另有每戶每月的基本電費 household */
  readonly household: boolean;
  readonly energy:
    | { readonly type: 'flat' }
    /** 每月度數上限（最後一段為 Infinity） */
    | { readonly type: 'tiered'; readonly tiers: readonly number[] }
    | ({
        readonly type: 'tou';
        /** 每月總度數超過此數的部分，每度加計 extra */
        readonly extraAbove?: number;
      } & Schedule);
};

const lamp = '表燈（住商）';
const simple = (schedule: Schedule['schedule']) =>
  ({ type: 'tou', schedule, saturdayHalf: false, extraAbove: 2000 }) as const;
const standard = (schedule: Schedule['schedule']) =>
  ({ type: 'tou', schedule, saturdayHalf: true }) as const;
const tiered = (...tiers: number[]) =>
  ({ type: 'tiered', tiers: [...tiers, Infinity] }) as const;

const lampPlan = (
  id: string,
  name: string,
  energy: Plan['energy'],
  basic: Plan['basic'],
): Plan => ({
  id,
  group: lamp,
  name,
  supply: 'low',
  basic,
  household: basic === 'kW',
  energy,
});
const powerPlan = (
  id: string,
  group: string,
  name: string,
  energy: Plan['energy'],
): Plan => ({
  id,
  group,
  name,
  supply: group === '低壓電力' ? 'low' : 'high',
  basic: 'kW',
  household: group === '低壓電力' && energy.type === 'tou',
  energy,
});

export const plans: readonly Plan[] = [
  lampPlan(
    'lamp-home',
    '非營業用（累進）',
    tiered(120, 330, 500, 700, 1000),
    null,
  ),
  lampPlan('lamp-flat', '營業用（累進）', tiered(330, 700, 1500, 3000), null),
  lampPlan('lamp-two', '簡易型時間電價二段式', simple('two'), '戶'),
  lampPlan('lamp-three', '簡易型時間電價三段式', simple('three'), '戶'),
  lampPlan('lamp-std-two', '標準型時間電價二段式', standard('two'), 'kW'),
  lampPlan('lamp-std-three', '標準型時間電價三段式', standard('three'), 'kW'),
  powerPlan('low-flat', '低壓電力', '非時間電價', { type: 'flat' }),
  powerPlan('low-two', '低壓電力', '二段式時間電價', standard('two')),
  powerPlan('low-three', '低壓電力', '三段式時間電價', standard('three')),
  powerPlan('high-two', '高壓電力', '二段式時間電價', standard('two')),
  powerPlan('high-three', '高壓電力', '三段式時間電價', standard('three')),
  powerPlan('ehv-two', '特高壓電力', '二段式時間電價', standard('two')),
  powerPlan('ehv-three', '特高壓電力', '三段式時間電價', standard('three')),
];

export type HourUse = {
  readonly time: number;
  readonly kwh: number;
  /** 該小時內最高的 15 分鐘平均功率；沒有功率資料時不填 */
  readonly kw?: number;
};

/** 伺服器的逐時用量轉為試算資料；只有功率沒有用量的小時仍保留，用來判斷超約。 */
export const usesOf = (
  hours: readonly {
    readonly at: string;
    readonly usage: number | null;
    readonly maxKw: number | null;
  }[],
): HourUse[] =>
  hours.flatMap(({ at, usage, maxKw }) =>
    usage === null && maxKw === null
      ? []
      : [{ time: Date.parse(at), kwh: usage ?? 0, kw: maxKw ?? undefined }],
  );

export type Bill = {
  readonly plan: Plan;
  readonly kwh: number;
  /** 流動電費，含超過度數的加計 */
  readonly energyCharge: number;
  /** 超過 extraAbove 度的加計 */
  readonly extraCharge: number;
  readonly basicCharge: number;
  /** 超約附加費：超出契約 10% 以內按契約單價 2 倍，超過部分 3 倍 */
  readonly overage: number;
  readonly total: number;
  readonly bands: readonly { band: Band; kwh: number; charge: number }[];
  /** 本月採用的費率版本分段 */
  readonly periods: readonly RatePeriod[];
};

type Rates = RateVersion['rates'];

/** 各月計項目的金額：版本與季節在月中變動時，依各自天數占整月的比例加總。 */
function monthlyRates(
  periods: readonly RatePeriod[],
  now: number,
  supply: Supply,
) {
  const date = new Date(now);
  const shares = periods.flatMap(({ version, firstDay, days, share }) => {
    const count: Record<Season, number> = { summer: 0, other: 0 };
    for (let day = firstDay; day < firstDay + days; day++)
      count[
        seasonOf(new Date(date.getFullYear(), date.getMonth(), day), supply)
      ]++;
    return (['summer', 'other'] as const).map((season) => ({
      season,
      rates: version.rates,
      share: (share * count[season]) / days,
    }));
  });
  return (item: string) =>
    shares.reduce(
      (sum, { season, rates, share }) =>
        sum + (rates[`${item}.${season}`] ?? 0) * share,
      0,
    );
}

/** 累進流動電費；表燈的夏月起迄都在月初，整月為同一季節。 */
function tieredCharge(
  tiers: readonly number[],
  used: number,
  share: number,
  rates: Rates,
  season: Season,
) {
  let charge = 0;
  let floor = 0;
  for (const [index, upTo] of tiers.entries()) {
    if (used <= floor) break;
    const part = Math.min(used, upTo * share) - floor;
    charge += part * rates[`tier${index + 1}.${season}`];
    floor = upTo * share;
  }
  return charge;
}

/** 各時段的契約單價項目；離峰與週六半尖峰共用同一項。 */
const contractItem: Record<Band, string> = {
  peak: 'basic',
  half: 'basicHalf',
  sat: 'basicOff',
  off: 'basicOff',
};

/** 超約附加費：依序計算各時段超出瓩數，後面的時段扣除前面已計的部分。 */
function overageOf(
  { supply, energy }: Plan,
  uses: readonly HourUse[],
  contractKw: number,
  monthly: (item: string) => number,
) {
  // 有 15 分鐘功率時只以它判斷，沒有才以每小時平均估算
  const measured = uses.some(({ kw }) => kw !== undefined);
  const highest = new Map<Band, number>();
  for (const { time, kwh, kw } of uses) {
    const band =
      energy.type === 'tou' ? bandOf(new Date(time), supply, energy) : 'peak';
    const demand = measured ? (kw ?? 0) : kwh;
    highest.set(band, Math.max(highest.get(band) ?? 0, demand));
  }
  const limit = contractKw * 0.1;
  let counted = 0;
  let charge = 0;
  for (const band of bands) {
    const excess = (highest.get(band) ?? 0) - contractKw;
    if (excess <= counted) continue;
    const within = Math.min(excess, limit) - Math.min(counted, limit);
    const beyond = excess - counted - within;
    charge += (within * 2 + beyond * 3) * monthly(contractItem[band]);
    counted = excess;
  }
  return charge;
}

/**
 * 依一種計價方式試算本月至今的電費；基本電費以整月計，未計功率因數調整。
 * 本月跨費率生效日期或季節時，各小時用量依其日期計價，級距與基本電費按涵蓋天數比例計。
 */
export function billOf(
  plan: Plan,
  versions: readonly RateVersion[],
  uses: readonly HourUse[],
  /** 契約容量；未設定時不計依容量計收的基本電費與超約 */
  contractKw: number | undefined,
  now: number,
): Bill {
  const { energy, supply } = plan;
  const periods = monthPeriods(versions, now);
  const monthly = monthlyRates(periods, now, supply);
  const season = seasonOf(new Date(now), supply);
  const used = new Map<RateVersion, number>();
  const sums = new Map<Band, { kwh: number; charge: number }>();
  let energyCharge = 0;
  for (const { time, kwh } of uses) {
    const at = new Date(time);
    const version = versionAt(versions, at);
    used.set(version, (used.get(version) ?? 0) + kwh);
    if (energy.type === 'tiered') continue;
    const band = energy.type === 'tou' ? bandOf(at, supply, energy) : 'energy';
    const charge = kwh * version.rates[`${band}.${seasonOf(at, supply)}`];
    energyCharge += charge;
    if (band === 'energy') continue;
    const sum = sums.get(band) ?? { kwh: 0, charge: 0 };
    sums.set(band, { kwh: sum.kwh + kwh, charge: sum.charge + charge });
  }

  let extraCharge = 0;
  for (const { version, share } of periods) {
    const kwh = used.get(version) ?? 0;
    if (energy.type === 'tiered')
      energyCharge += tieredCharge(
        energy.tiers,
        kwh,
        share,
        version.rates,
        season,
      );
    else if (energy.type === 'tou' && energy.extraAbove)
      extraCharge +=
        Math.max(kwh - energy.extraAbove * share, 0) *
        version.rates[`extra.${season}`];
  }
  energyCharge += extraCharge;

  let basicCharge = plan.household ? monthly('household') : 0;
  let overage = 0;
  if (plan.basic === '戶') basicCharge += monthly('basic');
  else if (plan.basic === 'kW' && contractKw !== undefined) {
    basicCharge += monthly('basic') * contractKw;
    overage = overageOf(plan, uses, contractKw, monthly);
  }
  return {
    plan,
    kwh: uses.reduce((sum, { kwh }) => sum + kwh, 0),
    energyCharge,
    extraCharge,
    basicCharge,
    overage,
    total: energyCharge + basicCharge + overage,
    bands: bands
      .filter((band) => sums.has(band))
      .map((band) => ({ band, ...sums.get(band)! })),
    periods,
  };
}
