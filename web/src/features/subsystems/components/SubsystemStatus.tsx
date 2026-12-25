import type { SubsystemSummary } from '../api/overview-queries';

/** 監控總覽子系統卡片的狀態列：正常或異常，只列出不為零的數字。 */
export function SubsystemStatus({ summary }: { summary: SubsystemSummary }) {
  const state = summary.state === 'normal' ? '正常' : '異常';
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
    </span>
  );
}
