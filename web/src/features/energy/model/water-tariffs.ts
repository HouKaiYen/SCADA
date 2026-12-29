import {
  monthPeriods,
  prorated,
  versionAt,
  type RatePeriod,
  type RateVersion,
} from './rate-periods';
import type { HourUse } from './tariffs';

/**
 * 自來水計價方式的結構。水費＝基本費（依水表口徑）＋用水費（累進）＋代徵費用。
 * 金額保存在伺服器、由工程人員維護；內建金額取自兩家自來水事業的公告。
 */
export type WaterLevy = {
  readonly item: string;
  readonly name: string;
  readonly basis: 'volume' | 'usage';
};

export type WaterPlan = {
  readonly id: string;
  readonly group: string;
  readonly name: string;
  /** 每月度數上限（最後一段為 Infinity） */
  readonly tiers: readonly number[];
  /** 代徵費用：依度數，或依未稅用水費的百分比 */
  readonly levies: readonly WaterLevy[];
};

export const calibers = [13, 20, 25, 40, 50, 75, 100, 150] as const;

const levies = (conservation: WaterLevy['basis']): readonly WaterLevy[] => [
  { item: 'levy.conservation', name: '水源保育與回饋費', basis: conservation },
  { item: 'levy.sewage', name: '污水下水道使用費', basis: 'volume' },
];

export const waterPlans: readonly WaterPlan[] = [
  {
    id: 'twc',
    group: '台灣自來水公司',
    name: '累進水價',
    tiers: [10, 30, 50, Infinity],
    levies: levies('usage'),
  },
  {
    id: 'tpe',
    group: '臺北自來水事業處',
    name: '累進水價',
    tiers: [20, 60, 200, 1000, Infinity],
    levies: levies('volume'),
  },
];

/** 用水費單價內含 5% 營業稅，代徵費用以未稅金額計算。 */
const vat = 1.05;

export type WaterBill = {
  readonly plan: WaterPlan;
  readonly m3: number;
  readonly usageCharge: number;
  /** 各段用水量與費用；跨版本時同一段合併，upTo 為整月的級距 */
  readonly tiers: readonly { upTo: number; m3: number; charge: number }[];
  readonly basicCharge: number;
  readonly levyCharge: number;
  readonly total: number;
  /** 本月採用的費率版本分段 */
  readonly periods: readonly RatePeriod[];
};

/**
 * 依一種計價方式試算本月至今的水費；基本費以整月計。
 * 本月跨費率生效日期時，各小時用量依其日期套用版本，級距與基本費按版本涵蓋天數比例計。
 */
export function waterBillOf(
  plan: WaterPlan,
  versions: readonly RateVersion[],
  uses: readonly HourUse[],
  caliber: number,
  now: number,
): WaterBill {
  const periods = monthPeriods(versions, now);
  const m3 = uses.reduce((sum, { kwh }) => sum + kwh, 0);
  const tiers: { upTo: number; m3: number; charge: number }[] = [];
  let levyCharge = 0;
  for (const { version, share } of periods) {
    const used = uses.reduce(
      (sum, use) =>
        versionAt(versions, new Date(use.time)) === version
          ? sum + use.kwh
          : sum,
      0,
    );
    let left = used;
    let floor = 0;
    let usage = 0;
    for (const [index, upTo] of plan.tiers.entries()) {
      if (left <= 0) break;
      const part = Math.min(left, upTo * share - floor);
      const tier = (tiers[index] ??= { upTo, m3: 0, charge: 0 });
      tier.m3 += part;
      const charge = part * version.rates[`tier${index + 1}`];
      tier.charge += charge;
      usage += charge;
      left -= part;
      floor = upTo * share;
    }
    levyCharge += plan.levies.reduce(
      (sum, { item, basis }) =>
        sum +
        version.rates[item] * (basis === 'usage' ? usage / vat / 100 : used),
      0,
    );
  }
  const usageCharge = tiers.reduce((sum, { charge }) => sum + charge, 0);
  const basicCharge = prorated(periods, `basic.${caliber}`);
  return {
    plan,
    m3,
    usageCharge,
    tiers,
    basicCharge,
    levyCharge,
    total: usageCharge + basicCharge + levyCharge,
    periods,
  };
}
