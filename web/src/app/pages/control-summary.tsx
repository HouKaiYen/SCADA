import { ControlSummary } from '@/features/control-history';
import type { PointLinks } from '@/features/equipment';

/** 監控畫面設備卡片上的控制摘要；警報開關旁已有最後變更與下次排程，只列紀錄。 */
export const monitoringControlSummary: PointLinks['controlSummary'] = (
  pointId,
  arming,
) => <ControlSummary pointId={pointId} arming={arming} historyOnly={arming} />;
