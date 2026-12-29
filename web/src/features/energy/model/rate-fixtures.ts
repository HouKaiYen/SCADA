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
  'lamp-home': season({
    tier1: [1.78, 1.78],
    tier2: [2.55, 2.26],
    tier3: [3.8, 3.13],
    tier4: [5.14, 4.24],
    tier5: [6.44, 5.27],
    tier6: [8.86, 7.03],
  }),
  'lamp-flat': season({
    tier1: [2.71, 2.28],
    tier2: [3.76, 3.1],
    tier3: [4.46, 3.61],
    tier4: [7.08, 5.56],
    tier5: [7.43, 5.83],
  }),
  'lamp-two': season({
    basic: [75, 75],
    peak: [5.16, 4.93],
    off: [2.06, 1.99],
    extra: [1.04, 1.04],
  }),
  'lamp-three': season({
    basic: [75, 75],
    peak: [7.13],
    half: [4.69, 4.48],
    off: [2.06, 1.99],
    extra: [1.04, 1.04],
  }),
  'lamp-std-two': season({
    basic: [236.2, 173.2],
    basicOff: [47.2, 34.6],
    household: [262.5, 262.5],
    peak: [5.54, 5.39],
    sat: [2.76, 2.65],
    off: [2.27, 2.15],
  }),
  'lamp-std-three': season({
    basic: [236.2, 173.2],
    basicHalf: [173.2, 173.2],
    basicOff: [47.2, 34.6],
    household: [262.5, 262.5],
    peak: [8.12],
    half: [5.02, 4.86],
    sat: [2.5, 2.4],
    off: [2.23, 2.12],
  }),
  'low-flat': season({ basic: [236.2, 173.2], energy: [4.08, 3.87] }),
  'low-two': season({
    basic: [236.2, 173.2],
    basicOff: [47.2, 34.6],
    household: [262.5, 262.5],
    peak: [5.54, 5.39],
    sat: [2.76, 2.65],
    off: [2.27, 2.15],
  }),
  'low-three': season({
    basic: [236.2, 173.2],
    basicHalf: [173.2, 173.2],
    basicOff: [47.2, 34.6],
    household: [262.5, 262.5],
    peak: [8.12],
    half: [5.02, 4.86],
    sat: [2.5, 2.4],
    off: [2.23, 2.12],
  }),
  'high-two': season({
    basic: [223.6, 166.9],
    basicOff: [44.7, 33.3],
    peak: [6.75, 6.37],
    sat: [2.77, 2.54],
    off: [2.71, 2.46],
  }),
  'high-three': season({
    basic: [223.6, 166.9],
    basicHalf: [166.9, 166.9],
    basicOff: [44.7, 33.3],
    peak: [9.39],
    half: [5.85, 5.47],
    sat: [2.6, 2.41],
    off: [2.53, 2.32],
  }),
  'ehv-two': season({
    basic: [217.3, 160.6],
    basicOff: [43.4, 32.1],
    peak: [6.17, 5.79],
    sat: [2.73, 2.48],
    off: [2.55, 2.28],
  }),
  'ehv-three': season({
    basic: [217.3, 160.6],
    basicHalf: [160.6, 160.6],
    basicOff: [43.4, 32.1],
    peak: [8.69],
    half: [5.38, 5.03],
    sat: [2.5, 2.31],
    off: [2.4, 2.18],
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
