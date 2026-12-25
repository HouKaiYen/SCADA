import type { SubsystemSummary } from '../api/overview-queries';

const stateText = {
  normal: '正常',
  abnormal: '異常',
  unknown: '狀態不明',
  unmonitored: '沒有監看中的點位',
} as const;

/** 監控總覽子系統卡片的狀態列：狀態與不為零的數字。 */
export function SubsystemStatus({ summary }: { summary: SubsystemSummary }) {
  const state = stateText[summary.state];
  return (
    <span className="subsystem-summary">
      <span className="status" data-state={state}>
        {state}
      </span>
      {summary.activeAlarms > 0 && <span>警報 {summary.activeAlarms}</span>}
      {summary.unacknowledged > 0 && (
        <span>未確認 {summary.unacknowledged}</span>
      )}
      {summary.offlineEquipment > 0 && (
        <span>離線設備 {summary.offlineEquipment}</span>
      )}
      {summary.unreadEquipment > 0 && (
        <span>尚未讀到的設備 {summary.unreadEquipment}</span>
      )}
    </span>
  );
}
