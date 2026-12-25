import type { RateVersion } from './rate-periods';

/** 測試用：遷移帶入的 2000/01/01 版本，金額與伺服器相同。 */
const season = (rows: Record<string, readonly number[]>) =>
  Object.fromEntries(
    Object.entries(rows).flatMap(([name, [summer, other]]) =>
      other === undefined
        ? [[`${name}.summer`, summer]]
        : [
            [`${name}.summer`, summer],
            [`${name}.other`, other],
          ],
    ),
  );

const water = (
  tiers: readonly number[],
  basic: readonly number[],
  conservation: number,
) =>
  Object.fromEntries([
    ...tiers.map((rate, index) => [`tier${index + 1}`, rate]),
    ...[13, 20, 25, 40, 50, 75, 100, 150].map((caliber, index) => [
      `basic.${caliber}`,
      basic[index],
    ]),
    ['levy.conservation', conservation],
    ['levy.sewage', 5],
  ]);

const built: Record<string, Record<string, number>> = {
  'lamp-flat': season({
    basic: [0, 0],
    tier1: [3.16, 2.71],
    tier2: [4.07, 3.41],
    tier3: [5.43, 4.52],
    tier4: [7.33, 6.11],
  }),
  'lamp-two': season({
    basic: [75, 75],
    peak: [5.16, 4.93],
    off: [2.06, 1.99],
  }),
  'lamp-three': season({
    basic: [75, 75],
    peak: [7.13],
    half: [4.69, 4.48],
    off: [2.06, 1.99],
  }),
  'low-flat': season({ basic: [236.2, 173.2], energy: [4.08, 3.85] }),
  'low-two': season({
    basic: [236.2, 173.2],
    peak: [5.05, 4.82],
    off: [2.18, 2.07],
  }),
  'high-two': season({
    basic: [223.6, 166.9],
    peak: [6.75, 6.37],
    off: [2.71, 2.46],
  }),
  'high-three': season({
    basic: [223.6, 166.9],
    peak: [9.39],
    half: [5.85, 5.47],
    off: [2.53, 2.32],
  }),
  twc: water(
    [7.35, 9.45, 11.55, 12.075],
    [17.85, 35.7, 66.15, 196.35, 357, 963.9, 1909.95, 5301.45],
    5,
  ),
  tpe: water(
    [5, 6.7, 8.5, 14, 20],
    [17, 68, 126, 374, 680, 1836, 3638, 10098],
    0.5,
  ),
};

export const builtVersion = (
  planId: string,
  effectiveFrom = '2000-01-01',
  changes: Record<string, number> = {},
): RateVersion => ({
  id: `${planId}@${effectiveFrom}`,
  effectiveFrom,
  rates: { ...built[planId], ...changes },
});

export const builtPlans = Object.keys(built).map((id) => ({
  id,
  revision: 0,
  versions: [builtVersion(id)],
}));
