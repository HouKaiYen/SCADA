import { ControlSummary } from '@/features/control-history/ControlSummary';
import type { PointLinks } from '@/features/equipment';

/** 監控畫面設備卡片上的控制摘要（最近一次控制、下一次排程）。 */
export const monitoringControlSummary: PointLinks['controlSummary'] = (
  pointId,
  arming,
) => <ControlSummary pointId={pointId} arming={arming} />;
