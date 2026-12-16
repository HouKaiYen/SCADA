import type { HourUse } from './tariffs';

/**
 * 自來水計價方式（示範費率）。水費＝基本費（依水表口徑）＋用水費（累進）＋代徵費用（每度）。
 * 單價參考網路整理，尚未核對台灣自來水公司與臺北自來水事業處公告；正式版由工程人員維護。
 */
export type WaterPlan = {
  readonly id: string;
  readonly group: string;
  readonly name: string;
  /** 每月度數上限（最後一段為 Infinity）與單價 */
  readonly tiers: readonly { upTo: number; rate: number }[];
  /** 每月基本費，依水表口徑（mm） */
  readonly basicByCaliber: Readonly<Record<number, number>>;
  /** 代徵費用（每度），例如污水下水道使用費、水源保育費 */
  readonly levies: readonly { name: string; rate: number }[];
};

export const calibers = [13, 20, 25, 40, 50, 75, 100, 150] as const;

export const waterPlans: readonly WaterPlan[] = [
  {
    id: 'twc',
    group: '台灣自來水公司',
    name: '累進水價',
    tiers: [
      { upTo: 10, rate: 7.35 },
      { upTo: 30, rate: 9.45 },
      { upTo: 50, rate: 11.55 },
      { upTo: Infinity, rate: 12.075 },
    ],
    basicByCaliber: {
      13: 17,
      20: 34,
      25: 68,
      40: 136,
      50: 272,
      75: 680,
      100: 1360,
      150: 3060,
    },
    levies: [
      { name: '水源保育費', rate: 0.5 },
      { name: '污水下水道使用費', rate: 5 },
    ],
  },
  {
    id: 'tpe',
    group: '臺北自來水事業處',
    name: '累進水價',
    tiers: [
      { upTo: 20, rate: 5 },
      { upTo: 60, rate: 6.7 },
      { upTo: 200, rate: 8.4 },
      { upTo: Infinity, rate: 9.1 },
    ],
    basicByCaliber: {
      13: 10,
      20: 20,
      25: 40,
      40: 100,
      50: 200,
      75: 500,
      100: 1000,
      150: 2500,
    },
    levies: [
      { name: '水源保育費', rate: 0.5 },
      { name: '污水下水道使用費', rate: 5 },
    ],
  },
];

export type WaterBill = {
  readonly plan: WaterPlan;
  readonly m3: number;
  readonly usageCharge: number;
  /** 各段用水量與費用 */
  readonly tiers: readonly { upTo: number; m3: number; charge: number }[];
  readonly basicCharge: number;
  readonly levyCharge: number;
  readonly total: number;
};

/** 依一種計價方式試算本月至今的水費；基本費以整月計。 */
export function waterBillOf(
  plan: WaterPlan,
  uses: readonly HourUse[],
  caliber: number,
): WaterBill {
  const m3 = uses.reduce((sum, { kwh }) => sum + kwh, 0);
  let left = m3;
  let floor = 0;
  const tiers: { upTo: number; m3: number; charge: number }[] = [];
  for (const { upTo, rate } of plan.tiers) {
    if (left <= 0) break;
    const part = Math.min(left, upTo - floor);
    tiers.push({ upTo, m3: part, charge: part * rate });
    left -= part;
    floor = upTo;
  }
  const usageCharge = tiers.reduce((sum, { charge }) => sum + charge, 0);
  const basicCharge = plan.basicByCaliber[caliber] ?? 0;
  const levyCharge = plan.levies.reduce((sum, { rate }) => sum + rate * m3, 0);
  return {
    plan,
    m3,
    usageCharge,
    tiers,
    basicCharge,
    levyCharge,
    total: usageCharge + basicCharge + levyCharge,
  };
}

export type WaterTariffSettings = {
  readonly billingId?: string;
  readonly caliber: number;
  readonly shownPlanIds: readonly string[];
};

const key = 'scada-preview-water-tariff';

export function loadWaterTariffSettings(): WaterTariffSettings {
  try {
    const value = JSON.parse(
      localStorage.getItem(key) ?? 'null',
    ) as WaterTariffSettings | null;
    if (value && Array.isArray(value.shownPlanIds)) return value;
  } catch {
    // 讀不到就用預設
  }
  return { caliber: 50, shownPlanIds: ['twc'] };
}

export function saveWaterTariffSettings(settings: WaterTariffSettings) {
  localStorage.setItem(key, JSON.stringify(settings));
}
