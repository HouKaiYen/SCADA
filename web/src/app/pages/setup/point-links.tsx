import { ControlSummary } from '@/features/control-history/ControlSummary';
import { pointUsage, usageText } from '@/features/control-usage/point-usage';
import type { BoardPlacement, PointLinks } from '@/features/equipment';
import { AlarmTargetField } from '@/features/alarm-location/AlarmTargetField';
import { boardShows, setBoardShows } from '@/features/point-board/board-pages';

/** 建置流程中，點位編輯畫面顯示的排程與連動使用情形、控制摘要、警報跳到欄位。 */
export const pointLinks: PointLinks = {
  usageWarning: (pointId, kind, action) =>
    usageText(pointUsage(pointId, kind), action),
  controlSummary: (pointId, arming) => (
    <ControlSummary pointId={pointId} arming={arming} previewNote />
  ),
  alarmTargetField: (props) => (
    <AlarmTargetField {...props} boardShows={boardShows} />
  ),
};

/** 設備與點位「出現的頁面」中的點位總表勾選。 */
export const boardPlacement: BoardPlacement = {
  shows: boardShows,
  setShows: setBoardShows,
};
