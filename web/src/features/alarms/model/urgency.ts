import type { AlarmLevel } from '@/features/equipment';
import { reactionLevel } from './alarm-event';
import { alarmLevels } from './alarm-rows';

type Ranked = {
  readonly level?: AlarmLevel | null;
  readonly raisedAt: string;
};

const rank = ({ level }: Ranked) => alarmLevels.indexOf(reactionLevel(level));

/** 等級較高者在前；同等級時間較新者在前。 */
export const byUrgency = <T extends Ranked>(alarms: readonly T[]): T[] =>
  [...alarms].sort(
    (a, b) => rank(a) - rank(b) || b.raisedAt.localeCompare(a.raisedAt),
  );
