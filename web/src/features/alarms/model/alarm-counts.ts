import type { AlarmLevel } from '@/features/equipment';

/** 即時警報則數；沒有分級的警報計入一般等級。 */
export type AlarmCounts = {
  /** 計入的未確認警報中最晚的發生時間，全部確認時帶回；沒有未確認警報時為 null */
  readonly through: string | null;
  readonly levels: readonly {
    readonly level: AlarmLevel;
    readonly active: number;
    readonly unacknowledged: number;
  }[];
};

export const activeCount = ({ levels }: AlarmCounts) =>
  levels.reduce((sum, { active }) => sum + active, 0);

export const unacknowledgedCount = (
  { levels }: AlarmCounts,
  included: (level: AlarmLevel) => boolean = () => true,
) =>
  levels.reduce(
    (sum, { level, unacknowledged }) =>
      included(level) ? sum + unacknowledged : sum,
    0,
  );
