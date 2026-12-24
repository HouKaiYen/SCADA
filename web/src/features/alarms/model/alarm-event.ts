import type { AlarmLevel } from '@/features/equipment';

/** 即時連線推送的 `AlarmEvent`。 */
export type AlarmEvent = {
  readonly id: string;
  readonly change: 'raised' | 'acknowledged' | 'recovered';
  readonly level: AlarmLevel | null;
  readonly text: string;
  readonly subsystemId: string;
  readonly pageName: string | null;
  readonly equipmentName: string | null;
  readonly raisedAt: string;
  readonly href: string | null;
  readonly rule?: string | null;
  readonly acknowledgedBy: string | null;
  readonly acknowledgedAt: string | null;
};

/** 沒有分級的警報比照一般等級反應：會提醒，預設不切換畫面。 */
export const reactionLevel = (level: AlarmLevel | null | undefined) =>
  level ?? '一般';
