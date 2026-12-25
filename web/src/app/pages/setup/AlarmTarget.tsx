import type { ComponentProps } from 'react';
import { AlarmTargetField } from '@/features/alarm-location';
import { useBoardPlacement } from '@/features/point-board';

/** 警報跳到欄位：可選的目標含放了此設備或點位的點位總表。 */
export function AlarmTarget(
  props: Omit<ComponentProps<typeof AlarmTargetField>, 'boardShows'>,
) {
  const { shows } = useBoardPlacement();
  return <AlarmTargetField {...props} boardShows={shows} />;
}
