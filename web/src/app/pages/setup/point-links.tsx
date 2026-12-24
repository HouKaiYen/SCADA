import { ControlSummary } from '@/features/control-history';
import { pointUsage, usageText } from '@/features/control-usage';
import type { PointLinks } from '@/features/equipment';
import { AlarmTarget } from './AlarmTarget';

/** 建置流程中，點位編輯畫面顯示的排程與連動使用情形、控制摘要、警報跳到欄位。 */
export const pointLinks: PointLinks = {
  usageWarning: (pointId, kind, action) =>
    usageText(pointUsage(pointId, kind), action),
  controlSummary: (pointId, arming) => (
    <ControlSummary pointId={pointId} arming={arming} previewNote />
  ),
  alarmTargetField: (props) => <AlarmTarget {...props} />,
};
