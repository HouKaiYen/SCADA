/** 一個方案自某日起採用的費率；rates 的鍵為單價項目代碼。 */
export type RateVersion = {
  readonly id: string;
  /** yyyy-MM-dd */
  readonly effectiveFrom: string;
  readonly rates: Readonly<Record<string, number>>;
};

/** 內建公告費率的生效日期；只表示最早的版本，不是公告實施的日期。 */
export const builtInFrom = '2000-01-01';

/** 帳單月份中適用同一版本的連續日期。 */
export type RatePeriod = {
  readonly version: RateVersion;
  readonly firstDay: number;
  readonly lastDay: number;
  readonly days: number;
  /** 涵蓋天數佔當月天數的比例 */
  readonly share: number;
};

const two = (value: number) => String(value).padStart(2, '0');

export const dayKey = (date: Date) =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

/**
 * 某一天採用的版本：生效日期不晚於當天的最新版本；早於最早版本的日期沿用最早版本。
 * versions 依生效日期由舊到新，至少一個。
 */
export function versionAt(versions: readonly RateVersion[], date: Date) {
  const day = dayKey(date);
  return (
    [...versions].reverse().find(({ effectiveFrom }) => effectiveFrom <= day) ??
    versions[0]
  );
}

/** now 所在月份依版本分段；整月只有一個版本時只有一段，比例為 1。 */
export function monthPeriods(
  versions: readonly RateVersion[],
  now: number,
): readonly RatePeriod[] {
  const date = new Date(now);
  const year = date.getFullYear();
  const month = date.getMonth();
  const total = new Date(year, month + 1, 0).getDate();
  const runs: { version: RateVersion; firstDay: number; lastDay: number }[] =
    [];
  for (let day = 1; day <= total; day++) {
    const version = versionAt(versions, new Date(year, month, day));
    const last = runs.at(-1);
    if (last?.version === version) last.lastDay = day;
    else runs.push({ version, firstDay: day, lastDay: day });
  }
  return runs.map((run) => {
    const days = run.lastDay - run.firstDay + 1;
    return { ...run, days, share: days / total };
  });
}

/** 依各版本涵蓋天數比例加總的金額（基本電費、基本費）。 */
export const prorated = (
  periods: readonly RatePeriod[],
  item: string,
): number =>
  periods.reduce(
    (sum, { version, share }) => sum + (version.rates[item] ?? 0) * share,
    0,
  );
